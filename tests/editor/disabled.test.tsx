import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { DocumentEditor, fireEvent, render, screen } from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures([
    'floating-overlays',
    'code-block',
    'table-block',
    'image-block',
    'image-upload',
  ])
})

describe('disabled 权限', () => {
  afterEach(() => vi.restoreAllMocks())

  it('阻断所有文本块、代码区、任务列表和表格单元格的输入', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        disabled
        value={
          '# 标题\n\n> 引用\n\n- 列表项\n\n- [ ] 任务\n\n| 单元格 |\n| --- |\n\n```ts\nconst a = 1\n```'
        }
        onChange={onChange}
      />,
    )

    const editables = Array.from(
      container.querySelectorAll<HTMLElement>('[data-editor-input]'),
    )
    expect(editables.length).toBeGreaterThan(0)
    editables.forEach((editable) => {
      expect(editable).toHaveAttribute('contenteditable', 'false')
      editable.innerHTML = '被改了'
      fireEvent.input(editable)
      fireEvent.compositionEnd(editable)
    })
    expect(onChange).not.toHaveBeenCalled()

    const code = screen.getByLabelText('代码内容')
    expect(code).toBeDisabled()
    fireEvent.change(code, { target: { value: '被改了' } })
    const language = screen.getByLabelText('代码语言')
    expect(language).toBeDisabled()
    fireEvent.change(language, { target: { value: 'js' } })
    const checkbox = screen.getByRole('checkbox', { name: '任务 1' })
    expect(checkbox).toBeDisabled()
    fireEvent.click(checkbox)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('阻断键盘拆分、移动、撤销、格式化和粘贴', () => {
    const onChange = vi.fn()
    const { container, rerender } = render(
      <DocumentEditor value="初始正文" onChange={onChange} />,
    )
    const paragraph = screen.getByText('初始正文')
    paragraph.focus()
    paragraph.innerHTML = '修改正文'
    fireEvent.input(paragraph)
    expect(onChange).toHaveBeenLastCalledWith('修改正文')

    onChange.mockClear()
    rerender(<DocumentEditor disabled value="修改正文" onChange={onChange} />)

    const text = paragraph.firstChild!
    const range = document.createRange()
    range.setStart(text, 1)
    range.setEnd(text, 2)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)

    fireEvent.keyDown(paragraph, { key: 'Enter' })
    fireEvent.keyDown(paragraph, { key: 'Backspace' })
    fireEvent.keyDown(paragraph, { key: 'ArrowUp', altKey: true })
    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    fireEvent.keyDown(paragraph, { key: 'b', ctrlKey: true })
    fireEvent.paste(paragraph, {
      clipboardData: { types: ['text/plain'], getData: () => '粘贴' },
    })

    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
    expect(
      screen.queryByText('不支持粘贴图片，请使用“上传图片”按钮'),
    ).not.toBeInTheDocument()

    const imageFile = new File(['image'], 'a.png', { type: 'image/png' })
    fireEvent.paste(paragraph, {
      clipboardData: {
        files: [imageFile],
        getData: () => '',
        items: [{ kind: 'file', type: 'image/png' }],
        types: ['Files', 'text/plain'],
      },
    })
    expect(
      screen.queryByText('不支持粘贴图片，请使用“上传图片”按钮'),
    ).not.toBeInTheDocument()
  })

  it('阻断工具入口、右键菜单和表格菜单', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        disabled
        value={'正文\n\n| 单元格 |\n| --- |'}
        onChange={onChange}
      />,
    )

    expect(
      screen
        .getAllByRole('button', { name: '打开块工具' })
        .every((button) => button.matches(':disabled')),
    ).toBe(true)
    expect(
      screen
        .getAllByRole('button', { name: '在此块后插入' })
        .every((button) => button.matches(':disabled')),
    ).toBe(true)
    expect(screen.getByRole('button', { name: '上传图片' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '导入 Markdown' })).toBeDisabled()
    expect(screen.getByLabelText('选择 Markdown 文件')).toBeDisabled()
    expect(
      document.querySelector<HTMLInputElement>(
        'input[type="file"][accept*="image"]',
      ),
    ).toBeDisabled()

    fireEvent.contextMenu(screen.getByText('正文'))
    expect(screen.queryByRole('toolbar', { name: '文字工具' })).toBeNull()
    expect(screen.queryByRole('menu')).toBeNull()

    fireEvent.contextMenu(screen.getByText('单元格'))
    expect(screen.queryByRole('menu', { name: '表格工具' })).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('阻断框选，并在切换为 disabled 时取消进行中的框选和临时工具', () => {
    const { container, rerender } = render(
      <DocumentEditor value={'第一段\n\n第二段'} onChange={vi.fn()} />,
    )
    const editor = screen.getByLabelText('块状 Markdown 编辑器')
    const documentSurface = container.querySelector<HTMLElement>(
      '.block-editor__document',
    )!
    const handles = screen.getAllByRole('button', { name: '打开块工具' })

    fireEvent.click(handles[0], { ctrlKey: true })
    fireEvent.click(handles[1], { ctrlKey: true })
    expect(
      screen.getByRole('toolbar', { name: '批量块工具' }),
    ).toBeInTheDocument()

    fireEvent.pointerDown(documentSurface, {
      button: 0,
      clientX: 10,
      clientY: 10,
      pointerId: 1,
    })
    fireEvent.pointerMove(editor, {
      clientX: 230,
      clientY: 130,
      pointerId: 1,
    })
    expect(
      container.querySelector('.block-editor__selection-rect'),
    ).toBeInTheDocument()

    rerender(
      <DocumentEditor disabled value={'第一段\n\n第二段'} onChange={vi.fn()} />,
    )

    expect(
      container.querySelector('.block-editor__selection-rect'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('toolbar', { name: '批量块工具' }),
    ).not.toBeInTheDocument()
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(0)
    expect(
      screen.queryByRole('menu', { name: '块工具' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('dialog', { name: '快捷键概览' }),
    ).not.toBeInTheDocument()

    fireEvent.pointerDown(documentSurface, {
      button: 0,
      clientX: 10,
      clientY: 10,
      pointerId: 2,
    })
    fireEvent.pointerMove(editor, {
      clientX: 230,
      clientY: 130,
      pointerId: 2,
    })
    expect(
      container.querySelector('.block-editor__selection-rect'),
    ).not.toBeInTheDocument()
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(0)
  })

  it('切换为 disabled 时关闭已打开的块工具、插入菜单和快捷键概览', () => {
    const { rerender } = render(
      <DocumentEditor value="正文" onChange={vi.fn()} />,
    )

    fireEvent.click(screen.getByRole('button', { name: '打开块工具' }))
    expect(screen.getByRole('menu', { name: '块工具' })).toBeInTheDocument()
    rerender(<DocumentEditor disabled value="正文" onChange={vi.fn()} />)
    expect(screen.queryByRole('menu', { name: '块工具' })).toBeNull()

    rerender(<DocumentEditor value="正文" onChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '在此块后插入' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    rerender(<DocumentEditor disabled value="正文" onChange={vi.fn()} />)
    expect(screen.queryByRole('menu')).toBeNull()

    rerender(<DocumentEditor value="正文" onChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '打开快捷键概览' }))
    expect(
      screen.getByRole('dialog', { name: '快捷键概览' }),
    ).toBeInTheDocument()
    rerender(<DocumentEditor disabled value="正文" onChange={vi.fn()} />)
    expect(screen.queryByRole('dialog', { name: '快捷键概览' })).toBeNull()
  })

  it('disabled 时图片不可选中，表格加号不渲染且列宽控件禁用', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        disabled
        value={'![封面](https://example.com/a.png)\n\n| 单元格 |\n| --- |'}
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    expect(screen.queryByRole('toolbar', { name: '图片工具' })).toBeNull()

    fireEvent.mouseEnter(screen.getByText('单元格').closest('th')!)
    expect(
      container.querySelectorAll('.block-editor__table-edge-button'),
    ).toHaveLength(0)
    const handles = screen.getAllByRole('separator')
    handles.forEach((handle) => {
      expect(handle).toHaveAttribute('aria-disabled', 'true')
      expect(handle).toHaveAttribute('tabindex', '-1')
    })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('切换为 disabled 时关闭图片裁剪对话框且不通知草稿', () => {
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const { container, rerender } = render(
      <DocumentEditor
        legacyImageFlow
        value="正文"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(
      container.querySelector('input[type="file"][accept*="image"]')!,
      {
        target: {
          files: [new File(['gif'], 'animation.gif', { type: 'image/gif' })],
        },
      },
    )
    expect(
      screen.getByRole('dialog', { name: '确认正文 GIF' }),
    ).toBeInTheDocument()

    rerender(
      <DocumentEditor
        disabled
        legacyImageFlow
        value="正文"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    expect(
      screen.queryByRole('dialog', { name: '确认正文 GIF' }),
    ).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    expect(onDraftCreate).not.toHaveBeenCalled()
  })
})
