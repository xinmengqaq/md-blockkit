import { describe, expect, it } from 'vitest'

import { parseMarkdownToBlocks } from '@/markdown/parseMarkdown'

describe('Markdown 解析', () => {
  it('空 Markdown 应解析为一个段落块', () => {
    expect(parseMarkdownToBlocks('')).toEqual([
      { id: expect.any(String), type: 'paragraph', html: '' },
    ])
  })

  it('段落标题引用列表任务列表代码块图片分割线表格应解析为对应块', () => {
    const blocks = parseMarkdownToBlocks(`# 标题

普通 **段落**

> 引用

- 列表

- [x] 任务

\`\`\`ts
const value = 1
\`\`\`

![封面](https://example.com/a.png)

---

| 名称 | 数量 |
| :--- | ---: |
| 苹果 | 2 |`)

    expect(blocks.map((block) => block.type)).toEqual([
      'heading',
      'paragraph',
      'quote',
      'unordered-list',
      'task-list',
      'code',
      'image',
      'divider',
      'table',
    ])
    expect(blocks[1]).toMatchObject({ html: '普通 <strong>段落</strong>' })
    expect(blocks.at(-1)).toMatchObject({ type: 'table', hasHeader: true })
  })

  it('一至六级标题应分别保留原层级', () => {
    const blocks = parseMarkdownToBlocks(
      '# 一\n\n## 二\n\n### 三\n\n#### 四\n\n##### 五\n\n###### 六',
    )

    expect(
      blocks.map((block) =>
        block.type === 'heading' ? block.level : null,
      ),
    ).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('受限 HTML 表格应解析并保留安全结构', () => {
    const [table] = parseMarkdownToBlocks(
      '<table><tbody><tr><td rowspan="2" style="text-align:center" onclick="bad()">内容</td></tr></tbody></table>',
    )

    expect(table).toMatchObject({
      type: 'table',
      rows: [[{ html: '内容', rowspan: 2, colspan: 1, align: 'center' }]],
    })
  })

  it('带排版设置的 HTML 图片应解析为对应图片块', () => {
    const [image] = parseMarkdownToBlocks(
      '<p style="color:red;text-align:center" onclick="bad()"><img src="https://example.com/a.png" alt="封面" onerror="bad()"></p>',
    )

    expect(image).toMatchObject({
      type: 'image',
      url: 'https://example.com/a.png',
      alt: '封面',
      align: 'center',
    })
  })

  it('带百分比宽度的 HTML 图片应解析并限制在安全范围内', () => {
    // Given 编辑器输出了居中且宽度为 75% 的图片
    const [image] = parseMarkdownToBlocks(
      '<p style="text-align:center"><img src="https://example.com/a.png" alt="封面" style="width:75%"></p>',
    )

    // When Markdown 被解析回图片块
    // Then 对齐和百分比宽度都应保留
    expect(image).toMatchObject({ type: 'image', align: 'center', width: 75 })
  })

  it('带 blob 地址的图片在回读时应保留地址', () => {
    const [image] = parseMarkdownToBlocks(
      '<p style="text-align:left"><img src="blob:preview" alt="封面" style="width:75%"></p>',
    )
    expect(image).toMatchObject({
      type: 'image',
      url: 'blob:preview',
      width: 75,
    })
  })

  it('带 data 图片地址在回读时应保留地址', () => {
    const url =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    const [image] = parseMarkdownToBlocks(
      `<p style="text-align:left"><img src="${url}" alt="封面" style="width:75%"></p>`,
    )
    expect(image).toMatchObject({ type: 'image', url, width: 75 })
  })

  it('默认左对齐样式被移除时仍应解析图片和宽度', () => {
    const [image] = parseMarkdownToBlocks(
      '<p><img src="https://example.com/a.png" alt="封面" style="width:75%"></p>',
    )
    expect(image).toMatchObject({ type: 'image', align: 'left', width: 75 })
  })
})
