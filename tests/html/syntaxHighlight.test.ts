import { describe, expect, it } from 'vitest'

import { highlightCode, normalizeCodeLanguage } from '@/html/syntaxHighlight'

describe('代码高亮', () => {
  it('应高亮已注册的语法', () => {
    expect(highlightCode('const a = 1', 'js')).toContain(
      '<span class="token keyword">const</span>',
    )
  })

  it('语法依赖链应注册成功（jsx 依赖 markup + javascript，tsx 依赖 jsx）', () => {
    expect(highlightCode('<div />', 'jsx')).toContain('token')
    expect(highlightCode('const a: number = 1', 'tsx')).toContain('token')
    expect(highlightCode('## 标题\n\n- 列表', 'markdown')).toContain('token')
  })

  it('未注册的语言应原样转义，不抛错', () => {
    expect(highlightCode('a < b', 'brainfuck')).toBe('a &lt; b')
    expect(highlightCode('a < b')).toBe('a &lt; b')
  })

  it('应规范化常见别名', () => {
    expect(normalizeCodeLanguage('TS')).toBe('typescript')
    expect(normalizeCodeLanguage('py')).toBe('python')
    expect(normalizeCodeLanguage('sh')).toBe('bash')
    expect(normalizeCodeLanguage('unknown')).toBeUndefined()
  })

  it('不应写入全局 Prism（宿主可能自己在用）', () => {
    highlightCode('const a = 1', 'js')
    expect((globalThis as { Prism?: unknown }).Prism).toBeUndefined()
  })
})
