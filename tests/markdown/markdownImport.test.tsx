import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { DocumentEditor } from '@/editor/DocumentEditor'
import type { ValidateFile } from '@/editor/types'
import { MarkdownImportControl } from '@/editor/toolbars/MarkdownImportControl'
import { normalizeMarkdownImport } from '@/markdown/markdownImport'

import { preloadEditorFeatures } from '@/loader'

beforeAll(async () => {
  await preloadEditorFeatures(['code-block', 'table-block', 'image-block'])
})


const markdownFile = (name: string, content: string) =>
  Object.assign(new File([content], name, { type: 'text/markdown' }), {
    text: vi.fn().mockResolvedValue(content),
  })

describe('Markdown 导入', () => {
  it('应将 Obsidian Markdown 解析为正文并忽略所有图片', () => {
    const markdown = `## 安装

| 组件 | 作用 |
| --- | --- |
| PostgreSQL | 服务端 |

\`\`\`sql
SELECT version();
\`\`\`

> [!warning] 常见误解
> - 第一项
> - 第二项

上一章：[[01-PostgreSQL 是什么]] · 下一章：[[03-基本结构|基本结构]]

![远程图片](https://example.com/postgres.png)

![引用图片][cover]

[cover]: ./cover.png

![[本地截图.png]]`

    const result = normalizeMarkdownImport(markdown)

    expect(result).toContain('## 安装')
    expect(result).toContain('| PostgreSQL | 服务端 |')
    expect(result).toContain('```sql')
    expect(result).toContain('警告：常见误解')
    expect(result).toContain('- 第一项')
    expect(result).toContain('上一章：01-PostgreSQL 是什么')
    expect(result).toContain('下一章：基本结构')
    expect(result).not.toContain('远程图片')
    expect(result).not.toContain('引用图片')
    expect(result).not.toContain('cover.png')
    expect(result).not.toContain('本地截图.png')
  })

  it('应在确认后用导入结果覆盖已有正文', async () => {
    const onImport = vi.fn()
    render(
      <MarkdownImportControl currentContent="已有正文" onImport={onImport} />,
    )

    fireEvent.change(screen.getByLabelText('选择 Markdown 文件'), {
      target: { files: [markdownFile('note.md', '# 导入正文')] },
    })

    expect(await screen.findByText('覆盖当前正文')).toBeInTheDocument()
    expect(onImport).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '确认导入' }))

    expect(onImport).toHaveBeenCalledWith('# 导入正文')
    expect(screen.getByRole('status')).toHaveTextContent('已导入 note.md')
  })

  it('应在取消覆盖时保留已有正文', async () => {
    const onImport = vi.fn()
    render(
      <MarkdownImportControl currentContent="已有正文" onImport={onImport} />,
    )

    fireEvent.change(screen.getByLabelText('选择 Markdown 文件'), {
      target: { files: [markdownFile('note.md', '# 导入正文')] },
    })
    fireEvent.click(await screen.findByRole('button', { name: '保留当前正文' }))

    expect(onImport).not.toHaveBeenCalled()
    expect(screen.queryByText('覆盖当前正文')).not.toBeInTheDocument()
  })

  it('应在文件无效或读取失败时提示错误并保留正文', async () => {
    const onImport = vi.fn()
    render(
      <MarkdownImportControl currentContent="已有正文" onImport={onImport} />,
    )

    fireEvent.change(screen.getByLabelText('选择 Markdown 文件'), {
      target: { files: [markdownFile('note.txt', '不是 Markdown')] },
    })

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '请选择 .md 文件',
    )
    expect(onImport).not.toHaveBeenCalled()

    const unreadableFile = Object.assign(
      new File(['正文'], 'broken.md', { type: 'text/markdown' }),
      { text: vi.fn().mockRejectedValue(new Error('read failed')) },
    )
    fireEvent.change(screen.getByLabelText('选择 Markdown 文件'), {
      target: { files: [unreadableFile] },
    })

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '无法读取 Markdown 文件，请重新选择',
    )
    expect(onImport).not.toHaveBeenCalled()
  })

  it('读取期间切换 disabled 时应取消且不写入或提示', async () => {
    let resolveText!: (content: string) => void
    const pendingFile = Object.assign(
      new File(['正文'], 'pending.md', { type: 'text/markdown' }),
      {
        text: vi.fn(
          () =>
            new Promise<string>((resolve) => {
              resolveText = resolve
            }),
        ),
      },
    )
    const onImport = vi.fn()
    const { rerender } = render(
      <MarkdownImportControl
        currentContent="已有正文"
        disabled={false}
        onImport={onImport}
      />,
    )

    fireEvent.change(screen.getByLabelText('选择 Markdown 文件'), {
      target: { files: [pendingFile] },
    })
    await waitFor(() => expect(pendingFile.text).toHaveBeenCalled())
    rerender(
      <MarkdownImportControl
        currentContent="已有正文"
        disabled
        onImport={onImport}
      />,
    )

    await act(async () => {
      resolveText('# 迟到的导入')
      await Promise.resolve()
    })

    expect(onImport).not.toHaveBeenCalled()
    expect(screen.queryByText('覆盖当前正文')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('覆盖确认弹窗打开时切换 disabled 应关闭弹窗', async () => {
    const onImport = vi.fn()
    const { rerender } = render(
      <MarkdownImportControl
        currentContent="已有正文"
        disabled={false}
        onImport={onImport}
      />,
    )

    fireEvent.change(screen.getByLabelText('选择 Markdown 文件'), {
      target: { files: [markdownFile('note.md', '# 导入正文')] },
    })
    expect(await screen.findByText('覆盖当前正文')).toBeInTheDocument()

    rerender(
      <MarkdownImportControl
        currentContent="已有正文"
        disabled
        onImport={onImport}
      />,
    )

    expect(screen.queryByText('覆盖当前正文')).not.toBeInTheDocument()
    expect(onImport).not.toHaveBeenCalled()
  })

  it('导入前先检查扩展名，再调用宿主 validateFile 并支持拒绝与抛错', async () => {
    const onImport = vi.fn()
    const validateFile = vi.fn<ValidateFile>(() => ({
      allowed: false,
      reason: '只允许站点文档',
    }))
    render(
      <MarkdownImportControl
        currentContent="已有正文"
        validateFile={validateFile}
        onImport={onImport}
      />,
    )

    fireEvent.change(screen.getByLabelText('选择 Markdown 文件'), {
      target: { files: [markdownFile('note.txt', '# 内容')] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '请选择 .md 文件',
    )
    expect(validateFile).not.toHaveBeenCalled()

    const md = markdownFile('blocked.md', '# 内容')
    fireEvent.change(screen.getByLabelText('选择 Markdown 文件'), {
      target: { files: [md] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '只允许站点文档',
    )
    expect(validateFile).toHaveBeenCalledWith({
      file: md,
      purpose: 'markdown',
      action: 'import',
    })
    expect(onImport).not.toHaveBeenCalled()
    expect(screen.queryByText('覆盖当前正文')).not.toBeInTheDocument()

    validateFile.mockImplementationOnce(() => {
      throw new Error('validate failed')
    })
    fireEvent.change(screen.getByLabelText('选择 Markdown 文件'), {
      target: { files: [markdownFile('error.md', '# 内容')] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '文件校验失败，请重试',
    )
    expect(onImport).not.toHaveBeenCalled()
  })

  it('覆盖确认列出将移除的图片引用与将转换的 Wiki 链接和 callout', async () => {
    const onImport = vi.fn()
    render(
      <MarkdownImportControl currentContent="已有正文" onImport={onImport} />,
    )
    const content = `# 新文档

![远程](https://example.com/a.png)

![[本地.png]]

上一章 [[Wiki 页面]]

> [!warning] 警告标题
> 正文`

    fireEvent.change(screen.getByLabelText('选择 Markdown 文件'), {
      target: { files: [markdownFile('note.md', content)] },
    })

    const dialog = await screen.findByRole('dialog', { name: '覆盖当前正文' })
    expect(dialog).toHaveTextContent('将移除 2 个图片引用：')
    expect(dialog).toHaveTextContent('![远程](https://example.com/a.png)')
    expect(dialog).toHaveTextContent('![[本地.png]]')
    expect(dialog).toHaveTextContent('将转换 1 处 Wiki 链接：')
    expect(dialog).toHaveTextContent('[[Wiki 页面]]')
    expect(dialog).toHaveTextContent('将转换 1 处 callout：')
    expect(dialog).toHaveTextContent('> [!warning] 警告标题')

    fireEvent.click(screen.getByRole('button', { name: '确认导入' }))
    expect(onImport).toHaveBeenCalledTimes(1)
    const imported = onImport.mock.calls[0][0] as string
    expect(imported).toContain('# 新文档')
    expect(imported).toContain('Wiki 页面')
    expect(imported).toContain('警告：警告标题')
    expect(imported).not.toContain('a.png')
    expect(imported).not.toContain('本地.png')
  })

  it('读取期间文档版本变化会静默丢弃旧结果', async () => {
    let resolveText!: (content: string) => void
    const pendingFile = Object.assign(
      new File(['正文'], 'pending.md', { type: 'text/markdown' }),
      {
        text: vi.fn(
          () =>
            new Promise<string>((resolve) => {
              resolveText = resolve
            }),
        ),
      },
    )
    const onImport = vi.fn()
    const { rerender } = render(
      <MarkdownImportControl
        currentContent="已有正文"
        documentRevision={1}
        onImport={onImport}
      />,
    )
    fireEvent.change(screen.getByLabelText('选择 Markdown 文件'), {
      target: { files: [pendingFile] },
    })
    await waitFor(() => expect(pendingFile.text).toHaveBeenCalled())
    rerender(
      <MarkdownImportControl
        currentContent="切换后的正文"
        documentRevision={2}
        onImport={onImport}
      />,
    )
    await act(async () => {
      resolveText('# 旧文档导入')
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onImport).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('编辑器内导入覆盖一次提交并可用一步撤销恢复原文', async () => {
    const onChange = vi.fn()
    const onDraftRelease = vi.fn()
    const draftUrl = 'blob:host-draft'
    const original = new File(['png'], 'a.png', { type: 'image/png' })
    const validateFile = vi.fn(() => true)
    const { container } = render(
      <DocumentEditor
        value="已有正文"
        validateFile={validateFile}
        onChange={onChange}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    const input = screen.getByLabelText('选择 Markdown 文件')
    fireEvent.change(input, {
      target: { files: [markdownFile('note.md', '# 导入正文')] },
    })
    expect(await screen.findByText('覆盖当前正文')).toBeInTheDocument()
    expect(validateFile).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'markdown', action: 'import' }),
    )
    fireEvent.click(screen.getByRole('button', { name: '确认导入' }))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('# 导入正文')
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)

    const heading = screen.getByRole('heading', { name: '导入正文' })
    fireEvent.focus(heading)
    fireEvent.keyDown(heading, { key: 'z', ctrlKey: true })
    expect(onChange).toHaveBeenLastCalledWith('已有正文')
    expect(onDraftRelease).not.toHaveBeenCalled()
    void draftUrl
    void original
  })

  it('Markdown 导入被拒绝或取消时保留原文与图片草稿', async () => {
    const onChange = vi.fn()
    const onDraftRelease = vi.fn()
    const url = 'blob:host-draft'
    const file = new File(['png'], 'a.png', { type: 'image/png' })
    const validateFile = vi.fn<ValidateFile>(() => ({
      allowed: false,
      reason: '文档过大',
    }))
    render(
      <DocumentEditor
        imageDrafts={
          new Map([
            [
              url,
              {
                id: 'd',
                originalFile: file,
                uploadBlob: file,
                previewUrl: url,
                type: 'static',
              },
            ],
          ])
        }
        value={`![图](${url})`}
        validateFile={validateFile}
        onChange={onChange}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    const input = screen.getByLabelText('选择 Markdown 文件')
    fireEvent.change(input, {
      target: { files: [markdownFile('big.md', '# 新文档')] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('文档过大')
    expect(onChange).not.toHaveBeenCalled()
    expect(onDraftRelease).not.toHaveBeenCalled()
    expect(screen.getByRole('img', { name: '图' })).toBeInTheDocument()

    validateFile.mockImplementation(() => true)
    fireEvent.change(input, {
      target: { files: [markdownFile('note.md', '# 新文档')] },
    })
    expect(await screen.findByText('覆盖当前正文')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '保留当前正文' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(onDraftRelease).not.toHaveBeenCalled()
    expect(screen.getByRole('img', { name: '图' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})