import { describe, expect, it } from 'vitest'

import {
  findBlockPath,
  getBlockAtPath,
  readTextAtPath,
  updateTextAtPath,
} from '@/model/commands'
import type { EditorBlock } from '@/model/types'

const cell = (id: string, html: string) => ({
  id,
  html,
  rowspan: 1,
  colspan: 1,
  align: 'left' as const,
})

const createBlocks = (): EditorBlock[] => [
  { id: 'paragraph-1', type: 'paragraph', html: '段落' },
  { id: 'heading-1', type: 'heading', level: 2, html: '标题' },
  { id: 'quote-1', type: 'quote', html: '引用' },
  {
    id: 'list-1',
    type: 'unordered-list',
    items: [
      { id: 'item-1', html: '第一项', indent: 0 },
      { id: 'item-2', html: '第二项', indent: 1 },
    ],
  },
  { id: 'code-1', type: 'code', language: 'ts', code: 'const a = 1' },
  {
    id: 'table-1',
    type: 'table',
    hasHeader: true,
    columnWidths: [],
    rows: [
      [cell('cell-a', '甲'), cell('cell-b', '乙')],
      [cell('cell-c', '丙'), cell('cell-d', '丁')],
    ],
  },
  {
    id: 'details-1',
    type: 'details',
    summaryHtml: '外层摘要',
    blocks: [
      { id: 'inner-paragraph', type: 'paragraph', html: '内层<b>文字</b>' },
      {
        id: 'inner-details',
        type: 'details',
        summaryHtml: '内层摘要',
        blocks: [{ id: 'deep-paragraph', type: 'paragraph', html: '深层' }],
      },
    ],
  },
]

describe('textEdit 块路径查找', () => {
  it('按块 id 找到顶层与嵌套详情路径，并按路径取回同一块', () => {
    const blocks = createBlocks()
    expect(findBlockPath(blocks, 'paragraph-1')).toEqual([0])
    expect(findBlockPath(blocks, 'details-1')).toEqual([6])
    expect(findBlockPath(blocks, 'inner-paragraph')).toEqual([6, 0])
    expect(findBlockPath(blocks, 'inner-details')).toEqual([6, 1])
    expect(findBlockPath(blocks, 'deep-paragraph')).toEqual([6, 1, 0])
    expect(findBlockPath(blocks, 'missing')).toBeNull()

    expect(getBlockAtPath(blocks, [0])).toBe(blocks[0])
    expect(getBlockAtPath(blocks, [6, 1, 0])).toEqual({
      id: 'deep-paragraph',
      type: 'paragraph',
      html: '深层',
    })
    expect(getBlockAtPath(blocks, [])).toBeNull()
    expect(getBlockAtPath(blocks, [99])).toBeNull()
    expect(getBlockAtPath(blocks, [0, 0])).toBeNull()
    expect(getBlockAtPath(blocks, [6, 99])).toBeNull()
    expect(getBlockAtPath(blocks, [-1])).toBeNull()
  })
})

describe('textEdit 按路径读取与更新文字内容', () => {
  it('读取段落、标题、引用、代码、列表项、表格单元格、详情摘要和嵌套块', () => {
    const blocks = createBlocks()
    expect(readTextAtPath(blocks, [0])).toBe('段落')
    expect(readTextAtPath(blocks, [1])).toBe('标题')
    expect(readTextAtPath(blocks, [2])).toBe('引用')
    expect(readTextAtPath(blocks, [4])).toBe('const a = 1')
    expect(
      readTextAtPath(blocks, [3], { kind: 'list-item', itemId: 'item-2' }),
    ).toBe('第二项')
    expect(
      readTextAtPath(blocks, [5], { kind: 'table-cell', cellId: 'cell-c' }),
    ).toBe('丙')
    expect(
      readTextAtPath(blocks, [6], { kind: 'details-summary' }),
    ).toBe('外层摘要')
    expect(
      readTextAtPath(blocks, [6, 1], { kind: 'details-summary' }),
    ).toBe('内层摘要')
    expect(readTextAtPath(blocks, [6, 0])).toBe('内层<b>文字</b>')
    expect(readTextAtPath(blocks, [6, 1, 0])).toBe('深层')

    expect(
      readTextAtPath(blocks, [3], { kind: 'list-item', itemId: 'missing' }),
    ).toBeNull()
    expect(
      readTextAtPath(blocks, [5], { kind: 'table-cell', cellId: 'missing' }),
    ).toBeNull()
    expect(readTextAtPath(blocks, [0], { kind: 'details-summary' })).toBeNull()
    expect(readTextAtPath(blocks, [3])).toBeNull()
    expect(readTextAtPath(blocks, [5])).toBeNull()
    expect(readTextAtPath(blocks, [99])).toBeNull()
  })

  it('按路径更新各类型内容并保持不可变', () => {
    const blocks = createBlocks()

    const nextParagraph = updateTextAtPath(blocks, [0], { kind: 'block' }, '新段落')
    expect(nextParagraph).not.toBe(blocks)
    expect(nextParagraph[0]).toEqual({ ...blocks[0], html: '新段落' })
    expect(readTextAtPath(blocks, [0])).toBe('段落')
    expect(nextParagraph[1]).toBe(blocks[1])

    const nextCode = updateTextAtPath(
      blocks,
      [4],
      { kind: 'block' },
      (current) => `${current}\nconst b = 2`,
    )
    expect(readTextAtPath(nextCode, [4])).toBe('const a = 1\nconst b = 2')

    const nextList = updateTextAtPath(
      blocks,
      [3],
      { kind: 'list-item', itemId: 'item-2' },
      '改后第二项',
    )
    expect(
      readTextAtPath(nextList, [3], { kind: 'list-item', itemId: 'item-1' }),
    ).toBe('第一项')
    expect(
      readTextAtPath(nextList, [3], { kind: 'list-item', itemId: 'item-2' }),
    ).toBe('改后第二项')
    expect(nextList[3]).not.toBe(blocks[3])

    const nextTable = updateTextAtPath(
      blocks,
      [5],
      { kind: 'table-cell', cellId: 'cell-c' },
      '改后丙',
    )
    expect(
      readTextAtPath(nextTable, [5], { kind: 'table-cell', cellId: 'cell-c' }),
    ).toBe('改后丙')
    expect(
      readTextAtPath(nextTable, [5], { kind: 'table-cell', cellId: 'cell-d' }),
    ).toBe('丁')

    const nextSummary = updateTextAtPath(
      blocks,
      [6],
      { kind: 'details-summary' },
      '新外层摘要',
    )
    expect(
      readTextAtPath(nextSummary, [6], { kind: 'details-summary' }),
    ).toBe('新外层摘要')
    expect(readTextAtPath(nextSummary, [6, 0])).toBe('内层<b>文字</b>')

    const nextNested = updateTextAtPath(
      blocks,
      [6, 1],
      { kind: 'details-summary' },
      '新内层摘要',
    )
    expect(
      readTextAtPath(nextNested, [6, 1], { kind: 'details-summary' }),
    ).toBe('新内层摘要')

    const nextDeep = updateTextAtPath(blocks, [6, 1, 0], { kind: 'block' }, '新深层')
    expect(readTextAtPath(nextDeep, [6, 1, 0])).toBe('新深层')
    expect(readTextAtPath(nextDeep, [6, 0])).toBe('内层<b>文字</b>')
    const deepDetails = getBlockAtPath(nextDeep, [6, 1])
    expect(deepDetails?.type).toBe('details')
  })

  it('无变化或无效目标返回原数组引用', () => {
    const blocks = createBlocks()
    expect(updateTextAtPath(blocks, [0], { kind: 'block' }, '段落')).toBe(blocks)
    expect(
      updateTextAtPath(
        blocks,
        [3],
        { kind: 'list-item', itemId: 'missing' },
        'x',
      ),
    ).toBe(blocks)
    expect(
      updateTextAtPath(
        blocks,
        [5],
        { kind: 'table-cell', cellId: 'missing' },
        'x',
      ),
    ).toBe(blocks)
    expect(updateTextAtPath(blocks, [0], { kind: 'details-summary' }, 'x')).toBe(
      blocks,
    )
    expect(updateTextAtPath(blocks, [99], { kind: 'block' }, 'x')).toBe(blocks)
    expect(updateTextAtPath(blocks, [], { kind: 'block' }, 'x')).toBe(blocks)
  })
})
