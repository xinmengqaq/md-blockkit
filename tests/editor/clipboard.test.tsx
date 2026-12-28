import { afterEach, describe, expect, it, vi } from 'vitest'

import { DocumentEditor, fireEvent, render, screen } from '../helpers'

const setCaret = (element: HTMLElement, offset: number) => {
  const text = element.firstChild
  if (!text) throw new Error('缺少可定位文字')
  const range = document.createRange()
  range.setStart(text, offset)
  range.collapse(true)
  window.getSelection()?.removeAllRanges()
  window.getSelection()?.addRange(range)
}

describe('DocumentEditor', () => {
  afterEach(() => vi.restoreAllMocks())

  it('顶层内联富文本片段应在光标处作为同一段内联内容粘贴', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="前文后文" onChange={onChange} />,
    )
    const paragraph = screen.getByText('前文后文')
    paragraph.focus()
    setCaret(paragraph, 2)

    fireEvent.paste(paragraph, {
      clipboardData: {
        types: ['text/html', 'text/plain'],
        getData: (type: string) =>
          type === 'text/html'
            ? '计算机<span>写好的</span><code>指令</code><span>数据</span><span>，比如</span><code>12</code>。'
            : '计算机写好的指令数据，比如12。',
      },
    })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
    const value = onChange.mock.lastCall?.[0] as string
    expect(value).not.toContain('\n\n')
    expect(value).toContain('前文计算机')
    expect(value).toContain('`指令`')
    expect(value).toContain('`12`')
    expect(value).toContain('后文')
  })

  it('块级段落内的行内代码与格式保持单段内联粘贴', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="你好！" onChange={onChange} />,
    )
    const paragraph = screen.getByText('你好！')
    paragraph.focus()
    setCaret(paragraph, 2)

    fireEvent.paste(paragraph, {
      clipboardData: {
        types: ['text/html', 'text/plain'],
        getData: (type: string) =>
          type === 'text/html'
            ? '<p>数据<code>12</code>和<strong>结果</strong></p>'
            : '数据12和结果',
      },
    })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
    expect(onChange).toHaveBeenLastCalledWith(
      '你好数据`12`和**结果**！',
    )
  })

  it('顶层文本、内联元素与块级元素混合时只在块边界分段且不产生空白块', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        legacyPaste
        value="当前段落"
        onChange={onChange}
      />,
    )

    fireEvent.paste(screen.getByText('当前段落'), {
      clipboardData: {
        types: ['text/html', 'text/plain'],
        getData: (type: string) =>
          type === 'text/html'
            ? '\n  <span>甲</span><code>乙</code>\n  <p>丙</p>\n  丁\n'
            : '甲乙\n\n丙\n\n丁',
      },
    })

    expect(onChange).toHaveBeenLastCalledWith(
      '当前段落\n\n<span>甲</span>`乙`\n\n丙\n\n丁',
    )
  })

  it.each([
    [
      '下划线',
      'snake_case_name with _em_',
      'snake_case_name with _em_',
    ],
    ['加粗标记', '**not bold**', '**not bold**'],
    ['标题标记', '# not a heading', '# not a heading'],
    [
      '字面标签',
      '&lt;img src="x" onerror="alert(1)"&gt;',
      '<img src="x" onerror="alert(1)">',
    ],
  ])(
    'text/html 顶层文本按字面保留：%s',
    (_name, html, literal) => {
      const onChange = vi.fn()
      const { container, unmount } = render(
        <DocumentEditor value="前文" onChange={onChange} />,
      )
      const paragraph = screen.getByText('前文')
      paragraph.focus()
      setCaret(paragraph, 2)

      fireEvent.paste(paragraph, {
        clipboardData: {
          types: ['text/html', 'text/plain'],
          getData: (type: string) =>
            type === 'text/html' ? html : literal,
        },
      })

      expect(onChange).toHaveBeenCalledTimes(1)
      expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
      const editable = container.querySelector('[data-editor-input]')
      expect(editable?.querySelector('em, strong, h1, img')).toBeNull()
      expect(editable?.textContent).toContain(literal)
      unmount()
    },
  )

  it('顶层字面文本与内联格式元素混合时只保留真实元素格式', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="前文" onChange={onChange} />,
    )
    const paragraph = screen.getByText('前文')
    paragraph.focus()
    setCaret(paragraph, 2)

    fireEvent.paste(paragraph, {
      clipboardData: {
        types: ['text/html', 'text/plain'],
        getData: (type: string) =>
          type === 'text/html'
            ? 'snake_case_name **not bold** _em_ <strong>真加粗</strong><em>斜体</em>'
            : '',
      },
    })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
    const editable = container.querySelector('[data-editor-input]')!
    expect(editable.querySelectorAll('strong')).toHaveLength(1)
    expect(editable.querySelector('strong')?.textContent).toBe('真加粗')
    expect(editable.querySelectorAll('em')).toHaveLength(1)
    expect(editable.querySelector('em')?.textContent).toBe('斜体')
    expect(editable.textContent).toContain('snake_case_name **not bold** _em_')
  })

  it.each([
    ['顶层 URL', 'https://example.com/path', 'https://example.com/path'],
    ['段落 URL', '<p>https://example.com/path</p>', 'https://example.com/path'],
    ['顶层邮箱', 'a@b.com', 'a@b.com'],
    ['段落邮箱', '<p>a@b.com</p>', 'a@b.com'],
    ['顶层 www', 'www.example.com', 'www.example.com'],
    ['段落 www', '<p>www.example.com</p>', 'www.example.com'],
    [
      '字面链接语法',
      '[not link](https://evil.example)',
      '[not link](https://evil.example)',
    ],
    [
      '段落字面链接语法',
      '<p>[not link](https://evil.example)</p>',
      '[not link](https://evil.example)',
    ],
  ])(
    'text/html 字面文本不生成自动链接：%s',
    (_name, html, literal) => {
      const onChange = vi.fn()
      const { container, unmount } = render(
        <DocumentEditor value="前文" onChange={onChange} />,
      )
      const paragraph = screen.getByText('前文')
      paragraph.focus()
      setCaret(paragraph, 2)

      fireEvent.paste(paragraph, {
        clipboardData: {
          types: ['text/html', 'text/plain'],
          getData: (type: string) =>
            type === 'text/html' ? html : literal,
        },
      })

      expect(onChange).toHaveBeenCalledTimes(1)
      expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
      const editable = container.querySelector('[data-editor-input]')!
      expect(editable.querySelector('a, [href]')).toBeNull()
      expect(editable.textContent).toBe(`前文${literal}`)
      expect(editable.innerHTML).not.toContain('\\')
      expect(onChange.mock.lastCall?.[0]).not.toContain('\\')
      unmount()
    },
  )

  it('text/html 字面特殊字符、实体与反斜杠保持原文不双重转义', () => {
    const literal =
      'a & b <tag> "quote" \\slash _em_ *bold* `code` [x](https://e.test) &amp;'
    const html =
      '<p>a &amp; b &lt;tag&gt; &quot;quote&quot; \\slash _em_ *bold* `code` [x](https://e.test) &amp;amp;</p>'
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="前文" onChange={onChange} />,
    )
    const paragraph = screen.getByText('前文')
    paragraph.focus()
    setCaret(paragraph, 2)

    fireEvent.paste(paragraph, {
      clipboardData: {
        types: ['text/html', 'text/plain'],
        getData: (type: string) => (type === 'text/html' ? html : literal),
      },
    })

    expect(onChange).toHaveBeenCalledTimes(1)
    const editable = container.querySelector('[data-editor-input]')!
    expect(editable.querySelector('a, strong, em, code, img')).toBeNull()
    expect(editable.textContent).toBe(`前文${literal}`)
  })

  it('占位符还原只处理文本节点，不修改 href/src/alt 与 span style 属性', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        legacyPaste
        value="当前段落"
        onChange={onChange}
      />,
    )

    fireEvent.paste(screen.getByText('当前段落'), {
      clipboardData: {
        types: ['text/html', 'text/plain'],
        getData: (type: string) =>
          type === 'text/html'
            ? [
                '<p><a href="https://e.com/&#109;bkliteral0z">a_b</a><span style="color:#111827">_c</span></p>',
                '<p><a href="https://e.com/&#109;bkliteral9z">x</a></p>',
              ].join('')
            : '',
      },
    })

    const links = container.querySelectorAll('a')
    expect(links).toHaveLength(2)
    expect(links[0]).toHaveAttribute(
      'href',
      'https://e.com/mbkliteral0z',
    )
    expect(links[0]).toHaveTextContent('a_b')
    expect(links[1]).toHaveAttribute(
      'href',
      'https://e.com/mbkliteral9z',
    )
    expect(links[1]).toHaveTextContent('x')
    const span = container.querySelector('span[style]')
    expect(span).toHaveAttribute('style', 'color:#111827')
    expect(span).toHaveTextContent('_c')
    expect(container.innerHTML).not.toContain('\\')
  })

  it('正文无占位符时带实体编码令牌的 href 不被改写', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        legacyPaste
        value="当前段落"
        onChange={onChange}
      />,
    )

    fireEvent.paste(screen.getByText('当前段落'), {
      clipboardData: {
        types: ['text/html', 'text/plain'],
        getData: (type: string) =>
          type === 'text/html'
            ? '<p><a href="https://e.com/&#109;bkliteral9z">x</a></p>'
            : '',
      },
    })

    const link = container.querySelector('a')!
    expect(link).toHaveAttribute('href', 'https://e.com/mbkliteral9z')
    expect(link).toHaveTextContent('x')
    expect(container.innerHTML).not.toContain('\\')
  })

  it('text/html 真实 strong/em/a 保留且与字面 URL 混排时只链接真实 a', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="前文" onChange={onChange} />,
    )
    const paragraph = screen.getByText('前文')
    paragraph.focus()
    setCaret(paragraph, 2)

    fireEvent.paste(paragraph, {
      clipboardData: {
        types: ['text/html', 'text/plain'],
        getData: (type: string) =>
          type === 'text/html'
            ? '<p><strong>真加粗</strong> https://example.com/lit <em>斜体</em> <a href="https://example.com/real">真实链接</a> a@b.com</p>'
            : '',
      },
    })

    expect(onChange).toHaveBeenCalledTimes(1)
    const editable = container.querySelector('[data-editor-input]')!
    expect(editable.querySelectorAll('strong')).toHaveLength(1)
    expect(editable.querySelector('strong')?.textContent).toBe('真加粗')
    expect(editable.querySelectorAll('em')).toHaveLength(1)
    expect(editable.querySelector('em')?.textContent).toBe('斜体')
    const links = editable.querySelectorAll('a')
    expect(links).toHaveLength(1)
    expect(links[0]?.getAttribute('href')).toBe('https://example.com/real')
    expect(links[0]).toHaveTextContent('真实链接')
    expect(editable.textContent).toBe(
      '前文真加粗 https://example.com/lit 斜体 真实链接 a@b.com',
    )
    expect(onChange.mock.lastCall?.[0]).not.toContain('\\')
  })

  it('text/html 段落内 br 换行在字面文本转义后仍保留', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="前文" onChange={onChange} />,
    )
    const paragraph = screen.getByText('前文')
    paragraph.focus()
    setCaret(paragraph, 2)

    fireEvent.paste(paragraph, {
      clipboardData: {
        types: ['text/html', 'text/plain'],
        getData: (type: string) =>
          type === 'text/html'
            ? '<p>第一行<br>https://example.com/path</p>'
            : '',
      },
    })

    expect(onChange).toHaveBeenCalledTimes(1)
    const editable = container.querySelector('[data-editor-input]')!
    expect(editable.querySelectorAll('a')).toHaveLength(0)
    expect(editable.querySelectorAll('br')).toHaveLength(1)
    expect(editable.textContent).toBe('前文第一行https://example.com/path')
    expect(onChange.mock.lastCall?.[0]).not.toContain('\\')
  })

  it('legacyPaste 顶层文本与段落中的字面 URL 分段后仍不生成链接', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor legacyPaste value="当前段落" onChange={onChange} />,
    )

    fireEvent.paste(screen.getByText('当前段落'), {
      clipboardData: {
        types: ['text/html', 'text/plain'],
        getData: (type: string) =>
          type === 'text/html'
            ? 'https://example.com/a<p>https://example.com/b</p>'
            : '',
      },
    })

    expect(onChange).toHaveBeenLastCalledWith(
      '当前段落\n\nhttps://example.com/a\n\nhttps://example.com/b',
    )
    expect(container.querySelectorAll('a')).toHaveLength(0)
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(3)
  })

  it('粘贴 Markdown 应解析为块并插入当前块后', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="当前段落" onChange={onChange} />)

    fireEvent.paste(screen.getByText('当前段落'), {
      clipboardData: {
        types: ['text/markdown', 'text/plain'],
        getData: (type: string) =>
          type === 'text/markdown' ? '## 粘贴标题\n\n粘贴正文' : '',
      },
    })

    expect(
      screen.getByRole('heading', { name: '粘贴标题' }),
    ).toBeInTheDocument()
    expect(onChange).toHaveBeenLastCalledWith(
      '当前段落\n\n## 粘贴标题\n\n粘贴正文',
    )
  })

  it('复制得到的纯文本 Markdown 源码应按 Markdown 解析', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="当前段落" onChange={onChange} />)

    fireEvent.paste(screen.getByText('当前段落'), {
      clipboardData: {
        types: ['text/plain'],
        getData: () => '## 粘贴标题\n\n- 列表项',
      },
    })

    expect(
      screen.getByRole('heading', { name: '粘贴标题' }),
    ).toBeInTheDocument()
    expect(screen.getByText('列表项')).toBeInTheDocument()
    expect(onChange).toHaveBeenLastCalledWith(
      '当前段落\n\n## 粘贴标题\n\n- 列表项',
    )
  })

  it('粘贴纯文本应按空行拆段且保留单换行', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="当前段落" onChange={onChange} />)

    fireEvent.paste(screen.getByText('当前段落'), {
      clipboardData: {
        types: ['text/plain'],
        getData: () => '第一行\n第二行\n\n下一段',
      },
    })

    expect(onChange).toHaveBeenLastCalledWith(
      '当前段落\n\n第一行  \n第二行\n\n下一段',
    )
  })

  it('粘贴 HTML 应保留安全格式并移除危险内容', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="当前段落" onChange={onChange} />)

    fireEvent.paste(screen.getByText('当前段落'), {
      clipboardData: {
        types: ['text/html', 'text/plain'],
        getData: (type: string) =>
          type === 'text/html'
            ? '<p><strong>安全内容</strong><script>alert(1)</script></p>'
            : '',
      },
    })

    expect(onChange).toHaveBeenLastCalledWith('当前段落\n\n**安全内容**')
    expect(onChange.mock.lastCall?.[0]).not.toContain('alert')
  })

  it('粘贴 HTML 五级、六级标题应保留层级', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="当前段落" onChange={onChange} />)

    fireEvent.paste(screen.getByText('当前段落'), {
      clipboardData: {
        types: ['text/html', 'text/plain'],
        getData: (type: string) =>
          type === 'text/html' ? '<h5>五级</h5><h6>六级</h6>' : '',
      },
    })

    expect(onChange).toHaveBeenLastCalledWith(
      '当前段落\n\n##### 五级\n\n###### 六级',
    )
  })

  it('legacyImageFlow 下粘贴图片应拒绝生成地址且不影响普通文本粘贴', () => {
    // Given 剪贴板同时可能包含图片和普通文本内容
    // When 管理员在正文编辑器中执行粘贴
    // Then 图片不上传也不生成本地地址，编辑器提示使用上传按钮且普通文本仍可正常插入
    const onChange = vi.fn()
    render(
      <DocumentEditor
        legacyImageFlow
        value="当前段落"
        onChange={onChange}
      />,
    )
    const editor = screen.getByText('当前段落')
    const image = new File(['image'], 'pasted.png', { type: 'image/png' })

    fireEvent.paste(editor, {
      clipboardData: {
        files: [image],
        getData: () => '不应随图片插入',
        items: [{ kind: 'file', type: 'image/png' }],
        types: ['Files', 'text/plain'],
      },
    })

    expect(onChange).not.toHaveBeenCalled()
    expect(
      screen.getByText('不支持粘贴图片，请使用“上传图片”按钮'),
    ).toBeInTheDocument()

    fireEvent.paste(editor, {
      clipboardData: {
        files: [],
        getData: () => '普通文本',
        items: [],
        types: ['text/plain'],
      },
    })
    expect(onChange).toHaveBeenLastCalledWith('当前段落\n\n普通文本')
  })
})
