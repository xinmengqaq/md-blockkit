import { waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { act, DocumentEditor, render, screen } from '../helpers'

const lazyBlocks = vi.hoisted(() => {
  const createGate = () => {
    let release: () => void = () => {}
    const promise = new Promise<void>((resolve) => {
      release = resolve
    })
    return { promise, release }
  }
  return {
    counts: { code: 0, table: 0, image: 0 },
    gates: {
      code: createGate(),
      table: createGate(),
      image: createGate(),
    },
  }
})

vi.mock('@/editor/blocks/CodeBlock', async (importOriginal) => {
  lazyBlocks.counts.code += 1
  await lazyBlocks.gates.code.promise
  return importOriginal<typeof import('@/editor/blocks/CodeBlock')>()
})

vi.mock('@/editor/blocks/table/TableBlock', async (importOriginal) => {
  lazyBlocks.counts.table += 1
  await lazyBlocks.gates.table.promise
  return importOriginal<typeof import('@/editor/blocks/table/TableBlock')>()
})

vi.mock('@/editor/blocks/image/ImageBlock', async (importOriginal) => {
  lazyBlocks.counts.image += 1
  await lazyBlocks.gates.image.promise
  return importOriginal<typeof import('@/editor/blocks/image/ImageBlock')>()
})

describe('块组件按需加载', () => {
  it('未预加载时代码块首次出现才加载，嵌套与顶层同类块共享一次请求', async () => {
    const value = `<details open>
<summary>代码</summary>

\`\`\`ts
const a = 1
\`\`\`

</details>

\`\`\`ts
const b = 2
\`\`\``
    const { container } = render(
      <DocumentEditor value={value} onChange={vi.fn()} />,
    )

    expect(
      container.querySelectorAll('[data-block-loading="code"]'),
    ).toHaveLength(2)
    expect(
      container.querySelectorAll('.block-editor__code-textarea'),
    ).toHaveLength(0)

    await waitFor(() => expect(lazyBlocks.counts.code).toBe(1))
    expect(screen.queryAllByLabelText('代码内容')).toHaveLength(0)

    await act(async () => {
      lazyBlocks.gates.code.release()
      await lazyBlocks.gates.code.promise
    })

    await waitFor(() => {
      expect(
        container.querySelectorAll('.block-editor__code-textarea'),
      ).toHaveLength(2)
    })
    expect(
      container.querySelectorAll('[data-block-loading="code"]'),
    ).toHaveLength(0)
    expect(lazyBlocks.counts.code).toBe(1)
  })

  it('预加载后代码块同步渲染且不重复请求', async () => {
    lazyBlocks.gates.code.release()
    const result = await preloadEditorFeatures(['code-block'])
    expect(result).toEqual({ loaded: ['code-block'], failed: [] })
    expect(lazyBlocks.counts.code).toBe(1)

    const value =
      '```ts\nconst a = 1\n```\n\n```ts\nconst b = 2\n```'
    const { container } = render(
      <DocumentEditor value={value} onChange={vi.fn()} />,
    )

    expect(
      container.querySelectorAll('[data-block-loading="code"]'),
    ).toHaveLength(0)
    expect(
      container.querySelectorAll('.block-editor__code-textarea'),
    ).toHaveLength(2)
    expect(lazyBlocks.counts.code).toBe(1)
  })

  it('预加载后表格块同步渲染且不重复请求', async () => {
    lazyBlocks.gates.table.release()
    const result = await preloadEditorFeatures(['table-block'])
    expect(result).toEqual({ loaded: ['table-block'], failed: [] })
    expect(lazyBlocks.counts.table).toBe(1)

    const value = '| A | B |\n| --- | --- |\n| C | D |\n\n| E | F |\n| --- | --- |\n| G | H |'
    const { container } = render(
      <DocumentEditor value={value} onChange={vi.fn()} />,
    )

    expect(container.querySelectorAll('[data-block-loading="table"]')).toHaveLength(0)
    expect(screen.getByText('A')).toBeInTheDocument()
    expect(screen.getByText('E')).toBeInTheDocument()
    expect(lazyBlocks.counts.table).toBe(1)
  })

  it('未预加载时图片块首次出现才加载，多个图片块共享一次请求', async () => {
    const { container } = render(
      <DocumentEditor
        value={'![一](https://example.com/1.png)\n\n![二](https://example.com/2.png)'}
        onChange={vi.fn()}
      />,
    )

    expect(
      container.querySelectorAll('[data-block-loading="image"]'),
    ).toHaveLength(2)

    await waitFor(() => expect(lazyBlocks.counts.image).toBe(1))
    expect(container.querySelectorAll('img')).toHaveLength(0)

    await act(async () => {
      lazyBlocks.gates.image.release()
      await lazyBlocks.gates.image.promise
    })

    await waitFor(() => {
      expect(container.querySelectorAll('img')).toHaveLength(2)
    })
    expect(
      container.querySelectorAll('[data-block-loading="image"]'),
    ).toHaveLength(0)
    expect(lazyBlocks.counts.image).toBe(1)
  })

  it('预加载后图片块同步渲染且不重复请求', async () => {
    lazyBlocks.gates.image.release()
    const result = await preloadEditorFeatures(['image-block'])
    expect(result).toEqual({ loaded: ['image-block'], failed: [] })
    expect(lazyBlocks.counts.image).toBe(1)

    const { container } = render(
      <DocumentEditor
        value={'![一](https://example.com/1.png)\n\n![二](https://example.com/2.png)'}
        onChange={vi.fn()}
      />,
    )

    expect(
      container.querySelectorAll('[data-block-loading="image"]'),
    ).toHaveLength(0)
    expect(container.querySelectorAll('img')).toHaveLength(2)
    expect(lazyBlocks.counts.image).toBe(1)
  })
})
