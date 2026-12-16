import { describe, expect, it } from 'vitest'

import {
  analyzeMarkdownImport,
  normalizeMarkdownImport,
} from '@/markdown/markdownImport'

describe('Markdown 导入报告', () => {
  it('忽略代码围栏与行内代码中的语法', () => {
    const markdown = `\`\`\`md
> [!warning] 不是 callout
![[本地.png]]
![远程](https://example.com/a.png)
[[Wiki 页面]]
\`\`\`

行内 \`![[本地.png]]\`、\`[[Wiki 页面]]\` 与 \`> [!note]\` 不转换。`

    expect(analyzeMarkdownImport(markdown)).toEqual({
      removedImages: [],
      wikiLinks: [],
      callouts: [],
    })
  })

  it('共享定义仍被普通链接引用时保留定义且不报告为移除图片', () => {
    const markdown = `![图片][shared]

[shared]: ./shared.png

[链接][shared]`

    expect(analyzeMarkdownImport(markdown).removedImages).toEqual([
      '![图片][shared]',
    ])
    const result = normalizeMarkdownImport(markdown)
    expect(result).toContain('[shared]: ./shared.png')
    expect(result).not.toContain('![图片][shared]')
  })

  it('报告实际移除的图片定义、Wiki 链接与 callout', () => {
    const markdown = `![引用图][cover]

[cover]: ./cover.png

![[本地.png]]

> [!warning] 警告标题
> 正文

上一章：[[Wiki 页面]]`

    expect(analyzeMarkdownImport(markdown)).toEqual({
      removedImages: ['![引用图][cover]', '[cover]: ./cover.png', '![[本地.png]]'],
      wikiLinks: ['[[Wiki 页面]]'],
      callouts: ['> [!warning] 警告标题'],
    })
  })
})
