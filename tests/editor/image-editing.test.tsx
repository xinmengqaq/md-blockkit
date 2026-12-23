import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  within,
} from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures([
    'floating-overlays',
    'image-crop',
    'image-viewer',
    'image-block',
    'image-upload',
  ])
})

const mockFrames = () => {
  const frames: FrameRequestCallback[] = []
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback)
    return frames.length
  })
  return frames
}

const flushFrames = (frames: FrameRequestCallback[]) => {
  act(() => {
    frames.splice(0).forEach((callback) => callback(0))
  })
}

const rect = (width: number, height: number) =>
  ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    toJSON: () => ({}),
  }) as DOMRect

const getFigure = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('.block-editor__image')!

const getStage = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('.block-editor__image-stage')!

describe('图片块内调整与查看', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    document.body.style.overflow = ''
  })

  it('替代文本即时预览、连续输入合并一步撤销', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'正文\n\n![封面](https://example.com/a.png)'}
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    const input = screen.getByRole('textbox', { name: '图片替代文本' })
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '新' } })
    fireEvent.change(input, { target: { value: '新标' } })
    fireEvent.change(input, { target: { value: '新标题' } })
    expect(screen.getByRole('img', { name: '新标题' })).toBeInTheDocument()

    const paragraph = screen.getByText('正文')
    fireEvent.focus(paragraph)
    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    expect(onChange).toHaveBeenLastCalledWith(
      '正文\n\n![封面](https://example.com/a.png)',
    )
    expect(screen.getByRole('img', { name: '封面' })).toBeInTheDocument()
  })

  it('替代文本 Esc 还原并关闭工具条回到图片', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="![封面](https://example.com/a.png)"
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    const input = screen.getByRole('textbox', { name: '图片替代文本' })
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '临时' } })
    fireEvent.keyDown(input, { key: 'Escape' })

    expect(screen.getByRole('img', { name: '封面' })).toBeInTheDocument()
    expect(onChange).toHaveBeenLastCalledWith(
      '![封面](https://example.com/a.png)',
    )
    expect(screen.queryByRole('toolbar', { name: '图片工具' })).toBeNull()
    expect(getFigure(container)).toHaveFocus()

    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    expect(
      screen.getByRole('toolbar', { name: '图片工具' }),
    ).toBeInTheDocument()
  })

  it('直接输入百分比宽度，Enter 提交一次并校验 1–100', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="![封面](https://example.com/a.png)"
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    expect(
      screen.queryByRole('combobox', { name: '图片大小' }),
    ).not.toBeInTheDocument()
    const widthInput = screen.getByRole('textbox', { name: '图片大小' })
    expect(widthInput).toHaveValue('100')
    expect(widthInput.closest('label')).toHaveTextContent('图片大小')

    fireEvent.change(widthInput, { target: { value: '75' } })
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.keyDown(widthInput, { key: 'Enter' })
    expect(getStage(container)).toHaveStyle({ width: '75%' })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith(
      '<p style="text-align:left"><img src="https://example.com/a.png" alt="封面" style="width:75%"></p>',
    )
    expect(screen.getByRole('img', { name: '封面' })).toHaveAttribute(
      'src',
      'https://example.com/a.png',
    )
    fireEvent.blur(widthInput)
    expect(onChange).toHaveBeenCalledTimes(1)

    fireEvent.change(widthInput, { target: { value: '0' } })
    fireEvent.keyDown(widthInput, { key: 'Enter' })
    expect(widthInput).toHaveValue('75')
    expect(widthInput).toHaveAttribute('aria-invalid', 'true')
    expect(onChange).toHaveBeenCalledTimes(1)

    fireEvent.change(widthInput, { target: { value: '101' } })
    fireEvent.blur(widthInput)
    expect(widthInput).toHaveValue('75')
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('精确宽度输入 63% 后 Enter 提交，Esc 取消，失焦不重复提交', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="![封面](https://example.com/a.png)"
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    const widthInput = screen.getByRole('textbox', { name: '图片大小' })

    fireEvent.change(widthInput, { target: { value: '63' } })
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.keyDown(widthInput, { key: 'Enter' })
    expect(getStage(container)).toHaveStyle({ width: '63%' })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith(
      '<p style="text-align:left"><img src="https://example.com/a.png" alt="封面" style="width:63%"></p>',
    )
    expect(widthInput).toHaveValue('63')
    fireEvent.blur(widthInput)
    expect(onChange).toHaveBeenCalledTimes(1)

    fireEvent.change(widthInput, { target: { value: '80' } })
    fireEvent.keyDown(widthInput, { key: 'Escape' })
    expect(widthInput).toHaveValue('63')
    expect(getStage(container)).toHaveStyle({ width: '63%' })
    expect(onChange).toHaveBeenCalledTimes(1)

    fireEvent.change(widthInput, { target: { value: '40' } })
    fireEvent.blur(widthInput)
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(getStage(container)).toHaveStyle({ width: '40%' })
    expect(screen.getByRole('img', { name: '封面' }).getAttribute('src')).toBe(
      'https://example.com/a.png',
    )
  })

  it('拖动右边缘实时预览百分比，松手提交一次，Esc 和 pointercancel 取消恢复', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="![封面](https://example.com/a.png)"
        onChange={onChange}
      />,
    )
    const image = screen.getByRole('img', { name: '封面' })
    const figure = getFigure(container)
    vi.spyOn(figure, 'getBoundingClientRect').mockReturnValue(rect(400, 200))
    fireEvent.click(image)
    fireEvent.load(image)
    const handle = screen.getByRole('separator', {
      name: '从右侧拖动调整图片宽度',
    })

    fireEvent.pointerDown(handle, { button: 0, clientX: 400 })
    fireEvent.pointerMove(window, { clientX: 200 })
    expect(screen.getByRole('status')).toHaveTextContent('50%')
    expect(getStage(container)).toHaveStyle({ width: '50%' })
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.pointerUp(window, { clientX: 200 })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(getStage(container)).toHaveStyle({ width: '50%' })
    expect(screen.getByRole('img', { name: '封面' })).toHaveAttribute(
      'src',
      'https://example.com/a.png',
    )

    fireEvent.pointerDown(handle, { button: 0, clientX: 200 })
    fireEvent.pointerMove(window, { clientX: 240 })
    expect(screen.getByRole('status')).toHaveTextContent('60%')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(getStage(container)).toHaveStyle({ width: '50%' })
    expect(screen.queryByRole('status')).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(1)

    fireEvent.pointerDown(handle, { button: 0, clientX: 200 })
    fireEvent.pointerMove(window, { clientX: 160 })
    expect(screen.getByRole('status')).toHaveTextContent('40%')
    fireEvent.pointerCancel(window)
    expect(getStage(container)).toHaveStyle({ width: '50%' })
    expect(onChange).toHaveBeenCalledTimes(1)

    fireEvent.pointerDown(handle, { button: 0, clientX: 200 })
    fireEvent.pointerUp(window, { clientX: 200 })
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('右对齐手柄在左侧，居中两侧手柄对称调整', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={
          '<p style="text-align:right"><img src="https://example.com/right.png" alt="右图" style="width:50%"></p>\n\n![中图](https://example.com/center.png)'
        }
        onChange={onChange}
      />,
    )
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      rect(400, 200),
    )
    fireEvent.click(screen.getByRole('img', { name: '右图' }))
    const rightImage = screen.getByRole('img', { name: '右图' })
    fireEvent.load(rightImage)
    expect(
      screen.queryByRole('separator', { name: '从右侧拖动调整图片宽度' }),
    ).toBeNull()
    const leftHandle = screen.getByRole('separator', {
      name: '从左侧拖动调整图片宽度',
    })
    fireEvent.pointerDown(leftHandle, { button: 0, clientX: 100 })
    fireEvent.pointerMove(window, { clientX: 0 })
    expect(screen.getByRole('status')).toHaveTextContent('75%')
    expect(container.querySelectorAll('img')).toHaveLength(2)
  })

  it('居中图片拖动一侧按两倍变化并限制在 1–100 整数', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={
          '<p style="text-align:center"><img src="https://example.com/a.png" alt="居中" style="width:50%"></p>'
        }
        onChange={onChange}
      />,
    )
    const figure = getFigure(container)
    vi.spyOn(figure, 'getBoundingClientRect').mockReturnValue(rect(400, 200))
    const image = screen.getByRole('img', { name: '居中' })
    fireEvent.click(image)
    fireEvent.load(image)
    const left = screen.getByRole('separator', {
      name: '从左侧拖动对称调整图片宽度',
    })
    const right = screen.getByRole('separator', {
      name: '从右侧拖动对称调整图片宽度',
    })
    expect(left).toBeInTheDocument()
    fireEvent.pointerDown(right, { button: 0, clientX: 300 })
    fireEvent.pointerMove(window, { clientX: 350 })
    expect(screen.getByRole('status')).toHaveTextContent('75%')
    fireEvent.pointerMove(window, { clientX: 1000 })
    expect(screen.getByRole('status')).toHaveTextContent('100%')
    fireEvent.pointerMove(window, { clientX: -1000 })
    expect(screen.getByRole('status')).toHaveTextContent('1%')
    fireEvent.pointerUp(window, { clientX: -1000 })
    expect(onChange).toHaveBeenLastCalledWith(
      '<p style="text-align:center"><img src="https://example.com/a.png" alt="居中" style="width:1%"></p>',
    )
  })

  it('Enter 进入下一可编辑块开头，或在图片后创建临时段落', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const firstView = render(
      <DocumentEditor
        value={'![一](https://example.com/1.png)\n\n下一段'}
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByRole('img', { name: '一' }))
    fireEvent.keyDown(
      screen.getByRole('img', { name: '一' }).closest('figure')!,
      { key: 'Enter' },
    )
    flushFrames(frames)
    expect(screen.getByText('下一段')).toHaveFocus()
    firstView.unmount()

    const { container } = render(
      <DocumentEditor
        value={
          '![一](https://example.com/1.png)\n\n![二](https://example.com/2.png)'
        }
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByRole('img', { name: '一' }))
    fireEvent.keyDown(
      screen.getByRole('img', { name: '一' }).closest('figure')!,
      { key: 'Enter' },
    )
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(3)
    expect(onChange).not.toHaveBeenCalled()
    flushFrames(frames)
    const blocks = container.querySelectorAll<HTMLElement>('[data-block-id]')
    const draftEditable = blocks[1].querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    expect(draftEditable).toHaveFocus()
    expect(draftEditable.textContent).toBe('')
    expect(blocks[2]).toContainElement(screen.getByRole('img', { name: '二' }))

    draftEditable.textContent = '继续写'
    fireEvent.input(draftEditable)
    expect(onChange).toHaveBeenLastCalledWith(
      '![一](https://example.com/1.png)\n\n继续写\n\n![二](https://example.com/2.png)',
    )
  })

  it('临时段落未输入时失焦或 Esc 消失且不产生历史', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="![一](https://example.com/1.png)"
        onChange={onChange}
      />,
    )
    const image = screen.getByRole('img', { name: '一' })
    fireEvent.click(image)
    fireEvent.keyDown(image.closest('figure')!, { key: 'Enter' })
    flushFrames(frames)
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
    const blocks = container.querySelectorAll<HTMLElement>('[data-block-id]')
    const editable = blocks[1].querySelector<HTMLElement>('[data-editor-input]')!
    expect(editable).toHaveFocus()

    fireEvent.keyDown(editable, { key: 'Escape' })
    flushFrames(frames)
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.click(image)
    fireEvent.keyDown(image.closest('figure')!, { key: 'Enter' })
    flushFrames(frames)
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
    const draft = container.querySelectorAll<HTMLElement>('[data-block-id]')[1]
    const draftInput = draft.querySelector<HTMLElement>('[data-editor-input]')!
    act(() => {
      draftInput.blur()
    })
    flushFrames(frames)
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('焦点在工具条输入框或按钮时 Enter 不触发继续写作', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="![封面](https://example.com/a.png)"
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    const altInput = screen.getByRole('textbox', { name: '图片替代文本' })
    fireEvent.focus(altInput)
    fireEvent.keyDown(altInput, { key: 'Enter' })
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)

    const align = screen.getByRole('button', { name: '图片左对齐' })
    fireEvent.keyDown(align, { key: 'Enter' })
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('查看大图默认适合宽度，可切原尺寸并缩放，不改变宿主滚动方式', () => {
    vi.stubGlobal('scrollTo', vi.fn())
    document.body.style.overflow = 'scroll'
    render(
      <DocumentEditor
        value="![长图](https://example.com/tall.png)"
        onChange={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('img', { name: '长图' }))
    const viewButton = screen.getByRole('button', { name: '查看大图' })
    viewButton.focus()
    fireEvent.click(viewButton)

    const dialog = screen.getByRole('dialog', { name: '查看大图' })
    expect(dialog).toBeInTheDocument()
    expect(document.body.style.overflow).toBe('scroll')
    const viewerImage = within(dialog).getByRole('img', { name: '长图' })
    Object.defineProperty(viewerImage, 'naturalWidth', {
      configurable: true,
      value: 1000,
    })
    Object.defineProperty(viewerImage, 'naturalHeight', {
      configurable: true,
      value: 2000,
    })
    fireEvent.load(viewerImage)
    expect(viewerImage).toHaveStyle({
      width: `${window.innerWidth - 32}px`,
    })
    expect(
      within(dialog).getByRole('button', { name: '适合宽度' }),
    ).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(within(dialog).getByRole('button', { name: '原尺寸' }))
    expect(viewerImage).toHaveStyle({ width: '1000px' })
    expect(
      within(dialog).getByRole('button', { name: '原尺寸' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByRole('status')).toHaveTextContent('100%')

    fireEvent.click(within(dialog).getByRole('button', { name: '放大图片' }))
    expect(viewerImage).toHaveStyle({ width: '1250px' })
    expect(within(dialog).getByRole('status')).toHaveTextContent('125%')
    fireEvent.click(within(dialog).getByRole('button', { name: '缩小图片' }))
    expect(viewerImage).toHaveStyle({ width: '1000px' })

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: '查看大图' })).toBeNull()
    expect(viewButton).toHaveFocus()
    expect(document.body.style.overflow).toBe('scroll')
    document.body.style.overflow = ''
  })

  it('双击打开查看器，缩放后可拖动平移，点击遮罩或关闭按钮可关闭', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value="![封面](https://example.com/a.png)"
        onChange={onChange}
      />,
    )
    const image = screen.getByRole('img', { name: '封面' })
    fireEvent.doubleClick(image)
    const dialog = screen.getByRole('dialog', { name: '查看大图' })
    const viewerImage = within(dialog).getByRole('img', { name: '封面' })
    Object.defineProperty(viewerImage, 'naturalWidth', {
      configurable: true,
      value: 2000,
    })
    Object.defineProperty(viewerImage, 'naturalHeight', {
      configurable: true,
      value: 1000,
    })
    fireEvent.load(viewerImage)
    fireEvent.click(within(dialog).getByRole('button', { name: '原尺寸' }))
    const viewport = dialog.querySelector<HTMLElement>(
      '.block-editor__image-viewer__viewport',
    )!
    Object.defineProperty(viewport, 'scrollWidth', {
      configurable: true,
      value: 2600,
    })
    Object.defineProperty(viewport, 'clientWidth', {
      configurable: true,
      value: 1200,
    })
    Object.defineProperty(viewport, 'scrollHeight', {
      configurable: true,
      value: 1200,
    })
    Object.defineProperty(viewport, 'clientHeight', {
      configurable: true,
      value: 700,
    })
    viewport.scrollLeft = 300
    viewport.scrollTop = 100
    fireEvent.pointerDown(viewport, { button: 0, clientX: 500, clientY: 300 })
    fireEvent.pointerMove(window, { clientX: 400, clientY: 250 })
    expect(viewport.scrollLeft).toBe(400)
    expect(viewport.scrollTop).toBe(150)
    fireEvent.pointerUp(window)

    fireEvent.click(dialog)
    fireEvent.click(dialog)
    expect(screen.queryByRole('dialog', { name: '查看大图' })).toBeNull()
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.doubleClick(screen.getByRole('img', { name: '封面' }))
    fireEvent.click(screen.getByRole('button', { name: '关闭大图查看' }))
    expect(screen.queryByRole('dialog', { name: '查看大图' })).toBeNull()

    fireEvent.doubleClick(screen.getByRole('img', { name: '封面' }))
    fireEvent.click(
      screen
        .getByRole('dialog', { name: '查看大图' })
        .querySelector('[data-image-viewer-frame]')!,
    )
    expect(screen.getByRole('dialog', { name: '查看大图' })).toBeInTheDocument()
  })

  it('加载失败占位可重试、更换和移除，重试不改文档', async () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value="![坏图](https://example.com/broken.png)"
        onChange={onChange}
      />,
    )
    fireEvent.error(screen.getByRole('img', { name: '坏图' }))
    expect(screen.getByText('图片加载失败')).toBeInTheDocument()
    expect(screen.getByText('https://example.com/broken.png')).toBeInTheDocument()
    expect(screen.getByText('替代文本：坏图')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(screen.getByRole('img', { name: '坏图' })).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('disabled 时关闭查看器并隐藏块内操作，readOnly 不提供替换移除', () => {
    const { rerender, container } = render(
      <DocumentEditor
        value="![封面](https://example.com/a.png)"
        onChange={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    fireEvent.click(screen.getByRole('button', { name: '查看大图' }))
    expect(screen.getByRole('dialog', { name: '查看大图' })).toBeInTheDocument()
    rerender(
      <DocumentEditor
        disabled
        value="![封面](https://example.com/a.png)"
        onChange={vi.fn()}
      />,
    )
    expect(screen.queryByRole('dialog', { name: '查看大图' })).toBeNull()
    fireEvent.error(screen.getByRole('img', { name: '封面' }))
    expect(screen.getByRole('button', { name: '重试' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '更换图片' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '移除图片' })).toBeDisabled()

    rerender(
      <DocumentEditor
        readOnly
        value="![封面](https://example.com/a.png)"
        onChange={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull()
    expect(screen.queryByRole('button', { name: '更换图片' })).toBeNull()
    expect(screen.queryByRole('button', { name: '移除图片' })).toBeNull()
    expect(getFigure(container)).not.toHaveAttribute('tabindex')
  })
})