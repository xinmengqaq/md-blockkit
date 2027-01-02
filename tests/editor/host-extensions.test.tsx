import { createRef } from 'react'
import { beforeAll, expect, it, vi } from 'vitest'
import type {
  DocumentEditorHandle,
  EditorActionContext,
  DocumentEditorProps,
} from '@/index'
import { preloadEditorFeatures } from '@/loader'
import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  selectText,
} from '../helpers'

beforeAll(() => preloadEditorFeatures(['code-block', 'floating-overlays']))

const mount = (value: string, props: Partial<DocumentEditorProps> = {}) => {
  const ref = createRef<DocumentEditorHandle>()
  const onChange = vi.fn()
  const view = render(
    <DocumentEditor ref={ref} value={value} onChange={onChange} {...props} />,
  )
  const api = ref.current!
  const blocks = () => api.getDocumentSnapshot().blocks
  const input = () =>
    view.container.querySelector<HTMLElement>('[data-editor-input]')!
  return { ...view, api, ref, onChange, blocks, input }
}

it('按引用插入多块只提交一次，撤销重做不会复活旧目标', () => {
  const { api, input, blocks, onChange } = mount('开头\n\n结尾')
  const target = api.captureInsertionTarget(blocks()[1].ref, 'before')!
  act(() => {
    expect(api.insertMarkdown('## 中间\n\n正文', target)).toBe(true)
  })
  expect(onChange).toHaveBeenCalledTimes(1)
  expect(blocks().map((block) => block.text)).toEqual([
    '开头',
    '中间',
    '正文',
    '结尾',
  ])
  fireEvent.keyDown(input(), { key: 'z', ctrlKey: true })
  expect(blocks()).toHaveLength(2)
  expect(api.insertMarkdown('过期', target)).toBe(false)
  fireEvent.keyDown(input(), { key: 'z', ctrlKey: true, shiftKey: true })
  expect(blocks()).toHaveLength(4)
  expect(api.replaceBlock(blocks()[1].ref, { markdown: '一\n\n二' })).toBe(
    false,
  )
})

it('嵌套代码块保留语言、元数据和正文，替换仅影响该块', () => {
  const { api, blocks, onChange } = mount(
    '<details open>\n<summary>标题</summary>\n\n```ts file="a b" x\nabc\n```\n</details>',
  )
  const inner = blocks()[0].children![0]
  expect(inner.language).toBe('ts')
  expect(inner.info).toBe('ts file="a b" x')
  expect(inner.markdown).toBe('```ts file="a b" x\nabc\n```')
  expect(inner.code).toBe('abc')
  act(() => {
    expect(
      api.replaceBlock(inner.ref, { type: 'code', info: 'ts x', code: '```' }),
    ).toBe(true)
  })
  expect(onChange.mock.lastCall![0]).toContain('````ts x\n```\n````')
  expect(api.replaceBlock(inner.ref, { markdown: '旧' })).toBe(false)
  expect(blocks()[0].children![0].code).toBe('```')
})

it('捕获选区后可失焦提交，恢复正文焦点与选区', () => {
  const { api, input, blocks } = mount('第一行\n\n第二行')
  const element = input()
  element.focus()
  selectText(element)
  const focus = api.captureFocus()!
  const target = api.captureInsertionTarget()!
  element.blur()
  window.getSelection()?.removeAllRanges()
  act(() => {
    expect(
      api.insertBlock({ type: 'code', language: 'js', code: 'x' }, target),
    ).toBe(true)
  })
  expect(blocks()[1].language).toBe('js')
  act(() => {
    expect(api.restoreFocus(focus)).toBe(true)
  })
  expect(document.activeElement).toBe(element)
  expect(window.getSelection()?.toString()).toBe('第一行')
})

it('拒绝跨实例、同内容换文档、已卸载、只读和待同步目标', () => {
  const { ref, api, blocks, rerender, input, onChange } = mount('标题')
  const old = blocks()[0].ref
  const other = mount('标题')
  expect(other.api.captureBlockTarget(old)).toBeNull()
  rerender(
    <DocumentEditor
      ref={ref}
      value="标题"
      onChange={onChange}
      documentKey="2"
    />,
  )
  expect(api.insertMarkdown('旧')).toBe(false)
  expect(ref.current!.replaceBlock(old, { markdown: '旧' })).toBe(false)
  input().focus()
  rerender(
    <DocumentEditor ref={ref} value="新" onChange={onChange} documentKey="2" />,
  )
  expect(ref.current!.insertMarkdown('挂起')).toBe(false)
  rerender(<DocumentEditor ref={ref} value="新" readOnly onChange={onChange} />)
  expect(ref.current!.insertMarkdown('只读')).toBe(false)
  expect(onChange).not.toHaveBeenCalled()
})

it('原生回退与宿主输入框快捷键各自独立', () => {
  const save = vi.fn()
  const { input } = mount('正文\n\n```js x\nabc\n```', {
    onSaveShortcut: save,
    renderBlock: (block) =>
      block.language === 'js' ? <input aria-label={block.info} /> : undefined,
  })
  const custom = screen.getByLabelText('js x')
  expect(fireEvent.keyDown(custom, { key: 's', ctrlKey: true })).toBe(true)
  expect(save).not.toHaveBeenCalled()
  fireEvent.keyDown(input(), { key: 's', ctrlKey: true })
  expect(save).toHaveBeenCalledOnce()
})

it('加号、右键、选区工具栏、代码操作区返回对应的块和位置', async () => {
  const run = vi.fn<(context: EditorActionContext) => void>()
  const { container, input } = mount('正文\n\n```js x\nabc\n```', {
    actions: [
      {
        id: 'x',
        label: '宿主',
        menus: ['insert', 'context', 'selection', 'code'],
        run,
      },
    ],
  })
  fireEvent.click(screen.getByText('宿主'))
  expect(run.mock.lastCall![0].block.info).toBe('js x')
  fireEvent.click(
    container.querySelector('.block-editor__insert-button--before')!,
  )
  fireEvent.click(
    container.querySelector('.block-editor__insert-menu button:last-child')!,
  )
  expect(run.mock.lastCall![0].insertionTarget.position).toBe('before')
  fireEvent.contextMenu(input(), { clientX: 10, clientY: 20 })
  fireEvent.click(await screen.findByRole('menuitem', { name: '宿主' }))
  expect(run.mock.lastCall![0].menu).toBe('context')
  const toolbar = await screen.findByRole('toolbar')
  fireEvent.click(toolbar.querySelector('.block-editor__host-action')!)
  expect(run.mock.lastCall![0].menu).toBe('selection')
})

it('斜杠动作支持键盘选择和失焦后替换触发块', () => {
  const run = vi.fn<(context: EditorActionContext) => void>()
  const { input, blocks } = mount('', {
    showSlashMenu: true,
    actions: [{ id: 'x', label: '宿主', menus: ['slash'], run }],
  })
  const element = input()
  element.focus()
  element.innerHTML = '/'
  fireEvent.input(element, { inputType: 'insertText', data: '/' })
  fireEvent.keyDown(element, { key: 'End' })
  fireEvent.keyDown(element, { key: 'Enter' })
  const { editor, insertionTarget } = run.mock.lastCall![0]
  element.blur()
  act(() => {
    expect(editor.insertMarkdown('## 完成', insertionTarget)).toBe(true)
  })
  expect(blocks().map((block) => block.markdown)).toEqual(['## 完成'])
})

it('代码框恢复光标选区，正文编辑保留围栏参数空格和实体', () => {
  const { api, blocks, onChange } = mount('```js   a=&amp; b\nabcdef\n```')
  const field = screen.getByLabelText('代码内容') as HTMLTextAreaElement
  field.focus()
  field.setSelectionRange(1, 4)
  const token = api.captureFocus()!
  const target = api.captureBlockTarget()!
  field.blur()
  field.setSelectionRange(0, 0)
  act(() => {
    expect(api.restoreFocus(token)).toBe(true)
  })
  expect([field.selectionStart, field.selectionEnd]).toEqual([1, 4])
  fireEvent.change(field, { target: { value: 'xyz' } })
  expect(blocks()[0].info).toBe('js   a=&amp; b')
  expect(onChange).toHaveBeenLastCalledWith('```js   a=&amp; b\nxyz\n```')
  expect(api.restoreFocus(token)).toBe(false)
  expect(api.replaceBlock(target, { markdown: '旧值' })).toBe(false)
})
