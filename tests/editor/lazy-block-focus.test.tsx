import { waitFor } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays'])
})

const lazyCode = vi.hoisted(() => {
  let release: () => void = () => {}
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return {
    importCount: 0,
    promise,
    release: () => release(),
  }
})

vi.mock('@/editor/blocks/CodeBlock', async (importOriginal) => {
  lazyCode.importCount += 1
  await lazyCode.promise
  return importOriginal<typeof import('@/editor/blocks/CodeBlock')>()
})

describe('惰性块加载后的焦点恢复', () => {
  it('转换到未加载的代码块时等待真实可编辑区挂载后聚焦', async () => {
    const { container } = render(
      <DocumentEditor value="正文" onChange={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: '打开块工具' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '转换' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '切换为代码块' }))

    await waitFor(() =>
      expect(
        container.querySelector('[data-block-loading="code"]'),
      ).not.toBeNull(),
    )
    await waitFor(() => expect(lazyCode.importCount).toBe(1))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(
      container.querySelector('.block-editor__code-textarea'),
    ).toBeNull()

    await act(async () => {
      lazyCode.release()
      await lazyCode.promise
    })

    const textarea = await waitFor(() => {
      const element = container.querySelector<HTMLTextAreaElement>(
        '.block-editor__code-textarea',
      )
      expect(element).not.toBeNull()
      return element!
    })
    expect(textarea).toHaveFocus()
  })
})
