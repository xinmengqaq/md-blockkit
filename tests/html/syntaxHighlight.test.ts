import { describe, expect, it } from 'vitest'

import {
  highlightCode,
  normalizeCodeLanguage,
  supportedCodeLanguages,
} from '@/html/syntaxHighlight'
import {
  preloadCodeLanguages,
  preloadEditorFeatures,
  supportedCodeLanguages as loaderCodeLanguages,
} from '@/loader'

describe('代码高亮', () => {
  it('引擎与语言尚未加载时应返回转义后的纯文本', () => {
    expect(highlightCode('const a = 1', 'js')).toBe('const a = 1')
    expect(highlightCode('a < b & c', 'javascript')).toBe(
      'a &lt; b &amp; c',
    )
    expect(highlightCode('a < b', 'plain')).toBe('a &lt; b')
  })

  it('supportedCodeLanguages 只读列表与 loader 导出一致且保留规范名', () => {
    expect(loaderCodeLanguages).toBe(supportedCodeLanguages)
    expect(Object.isFrozen(supportedCodeLanguages)).toBe(true)
    expect(supportedCodeLanguages).toContain('javascript')
    expect(supportedCodeLanguages).toContain('typescript')
    expect(supportedCodeLanguages).toContain('markup')
    expect(supportedCodeLanguages).toContain('jsx')
    expect(supportedCodeLanguages).toContain('tsx')
    expect(supportedCodeLanguages).toContain('powershell')
    expect(supportedCodeLanguages).not.toContain('js')
    expect(supportedCodeLanguages).not.toContain('html')
  })

  it('预加载引擎后应高亮 common 预设与 jsx/tsx/powershell', async () => {
    await preloadEditorFeatures(['code-highlight'])
    const result = await preloadCodeLanguages([
      'js',
      'go',
      'rust',
      'c',
      'cpp',
      'csharp',
      'jsx',
      'tsx',
      'markdown',
      'powershell',
      'ts',
      'py',
      'sh',
    ])
    expect(result.failed).toEqual([])
    expect(result.unsupported).toEqual([])

    expect(highlightCode('const a = 1', 'js')).toContain(
      '<span class="token keyword">const</span>',
    )
    const go = highlightCode(
      'package main\n\n// 注释\nfunc main() {\n\treturn\n}',
      'go',
    )
    expect(go).toContain('token keyword')
    expect(go).toContain('package')
    expect(go).toContain('func')
    expect(go).toContain('token comment')
    expect(highlightCode('fn main() {}', 'rust')).toContain('token')
    expect(highlightCode('#include <stdio.h>', 'c')).toContain('token')
    expect(highlightCode('std::cout << 1;', 'cpp')).toContain('token')
    expect(highlightCode('using System;', 'csharp')).toContain('token')
    expect(highlightCode('<div />', 'jsx')).toContain('token')
    expect(highlightCode('const a: number = 1', 'tsx')).toContain('token')
    expect(highlightCode('## 标题\n\n- 列表', 'markdown')).toContain('token')
    expect(highlightCode('Write-Host "hi"', 'powershell')).toContain('token')
    expect(highlightCode('const a = 1', 'ts')).toContain('token')
    expect(highlightCode('print(1)', 'py')).toContain('token')
    expect(highlightCode('echo hi', 'sh')).toContain('token')
  })

  it('plain/plaintext/text/txt 保持可用且不产生 token', async () => {
    const result = await preloadCodeLanguages([
      'plain',
      'plaintext',
      'text',
      'txt',
    ])
    expect(result).toEqual({
      loaded: ['plain', 'plaintext', 'text', 'txt'],
      unsupported: [],
      failed: [],
    })
    for (const language of ['plain', 'plaintext', 'text', 'txt']) {
      const html = highlightCode('a < b', language)
      expect(html).not.toContain('token')
      expect(html).not.toBe('a &lt; b')
    }
  })

  it('未注册的语言原样转义，不抛错', () => {
    expect(highlightCode('a < b', 'brainfuck')).toBe('a &lt; b')
    expect(highlightCode('a < b')).toBe('a &lt; b')
  })

  it('应规范化常见别名', () => {
    expect(normalizeCodeLanguage('TS')).toBe('typescript')
    expect(normalizeCodeLanguage('py')).toBe('python')
    expect(normalizeCodeLanguage('sh')).toBe('bash')
    expect(normalizeCodeLanguage('golang')).toBe('go')
    expect(normalizeCodeLanguage('ps1')).toBe('powershell')
    expect(normalizeCodeLanguage('htm')).toBe('markup')
    expect(normalizeCodeLanguage('zsh')).toBe('bash')
    expect(normalizeCodeLanguage('html')).toBe('markup')
    expect(normalizeCodeLanguage('unknown')).toBeUndefined()
  })

  it('preloadCodeLanguages 去重、区分未知并允许并发调用', async () => {
    const [first, second] = await Promise.all([
      preloadCodeLanguages(['js', 'javascript', 'ruby', 'unknown', 'unknown']),
      preloadCodeLanguages(['js', 'ruby']),
    ])
    expect(first).toEqual({
      loaded: ['javascript', 'ruby'],
      unsupported: ['unknown'],
      failed: [],
    })
    expect(second).toEqual({
      loaded: ['javascript', 'ruby'],
      unsupported: [],
      failed: [],
    })
  })

  it('preloadEditorFeatures 忽略未知项并去重', async () => {
    const result = await preloadEditorFeatures([
      'markdown-import',
      'markdown-import',
      'not-a-feature' as never,
    ])
    expect(result).toEqual({
      loaded: ['markdown-import'],
      failed: [],
    })
  })

  it('不应写入全局 Prism（宿主可能自己在用）', () => {
    highlightCode('const a = 1', 'js')
    expect((globalThis as { Prism?: unknown }).Prism).toBeUndefined()
  })
})
