import { beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { DocumentEditor, render } from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['code-block', 'table-block', 'image-block'])
})

describe('主题 DOM 钩子', () => {
  it('标题渲染为真实 h1–h6 并带层级类名', () => {
    const { container } = render(
      <DocumentEditor
        value={
          '# 一\n\n## 二\n\n### 三\n\n#### 四\n\n##### 五\n\n###### 六'
        }
        onChange={vi.fn()}
      />,
    )

    for (const level of [1, 2, 3, 4, 5, 6]) {
      const heading = container.querySelector(
        `h${level}.block-editor__heading.block-editor__heading--${level}.block-editor__editable`,
      )
      expect(heading).not.toBeNull()
    }
  })

  it('列表项暴露缩进层级，任务项保留原生勾选状态', () => {
    const { container } = render(
      <DocumentEditor
        value={'- 一级\n  - 二级\n\n- [x] 已完成\n- [ ] 未完成'}
        onChange={vi.fn()}
      />,
    )

    const items = Array.from(
      container.querySelectorAll('li[data-list-item-id]'),
    )
    expect(items.map((item) => item.getAttribute('data-indent'))).toEqual([
      '0',
      '1',
      '0',
      '0',
    ])

    const checkboxes = container.querySelectorAll<HTMLInputElement>(
      '.block-editor__list--task-list input[type="checkbox"]',
    )
    expect(checkboxes).toHaveLength(2)
    expect(checkboxes[0]).toBeChecked()
    expect(checkboxes[1]).not.toBeChecked()
  })

  it('正文块保留主题装饰所需类名', () => {
    const { container } = render(
      <DocumentEditor
        value={
          '> 引用\n\n```ts\nconst a = 1\n```\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n![图](https://example.com/a.png)\n\n---'
        }
        onChange={vi.fn()}
      />,
    )

    expect(container.querySelector('blockquote.block-editor__quote')).not.toBeNull()
    expect(container.querySelector('.block-editor__code')).not.toBeNull()
    expect(container.querySelector('.block-editor__table')).not.toBeNull()
    expect(container.querySelector('.block-editor__image')).not.toBeNull()
    expect(container.querySelector('hr.block-editor__divider')).not.toBeNull()
  })
})
