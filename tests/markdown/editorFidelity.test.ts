import { expect, it } from 'vitest'
import { parseMarkdownToBlocks as parse } from '@/markdown/parseMarkdown'
import { serializeBlocksToMarkdown as save } from '@/markdown/serializeMarkdown'
import { convertBlockChoice } from '@/model/commands'

it('彩色链接保留目标，非法协议仅保留文字', () => {
  const [block] = parse(
    save(
      parse(
        '<span style="color:#123456">[站点](/a)</span> [文字](javascript:bad)',
      ),
    ),
  )
  expect(block).toMatchObject({
    html: '<span style="color:#123456"><a href="/a">站点</a></span> 文字',
  })
})

it('无表头表格保留换行、合并、宽度、对齐和链接', () => {
  const source =
    '<table><colgroup><col style="width:130px"><col></colgroup><tbody><tr><td colspan="2"><a href="/a">A</a><br>B</td></tr><tr><td style="text-align:right">C</td><td>D</td></tr></tbody></table>'
  const [table] = parse(save(parse(source)))
  expect(table).toMatchObject({
    hasHeader: false,
    columnWidths: ['130px', ''],
    rows: [
      [{ colspan: 2, html: '<a href="/a">A</a><br>B' }],
      [{ align: 'right' }, { html: 'D' }],
    ],
  })
})

it('代码中的围栏和折叠标签不改变块边界', () => {
  const code = {
    type: 'code' as const,
    id: 'c',
    language: 'md',
    code: 'a\n```\nb',
  }
  expect(parse(save([code]))).toMatchObject([
    { type: 'code', language: 'md', code: code.code },
  ])
  expect(parse('`<details>x</details>`\n\n<details>y</details>')).toMatchObject(
    [
      {
        type: 'paragraph',
        html: '<code>&lt;details&gt;x&lt;/details&gt;</code>',
      },
      { type: 'details' },
    ],
  )
})

it('列表转换保留分项，快捷创建清空前缀', () => {
  const blocks = parse('- A\n  - B')
  const list = blocks[0]
  if (list.type !== 'unordered-list') throw new Error('list')
  expect(
    convertBlockChoice(blocks, list.id, { type: 'ordered-list' })[0],
  ).toMatchObject({
    items: list.items.map(({ id, html, indent }) => ({ id, html, indent })),
  })
  const ordered = convertBlockChoice(blocks, list.id, { type: 'ordered-list' })
  expect(parse(save(ordered))).toMatchObject([
    { items: [{ indent: 0 }, { indent: 1 }] },
  ])
  const p = [{ type: 'paragraph' as const, id: 'p', html: '1.' }]
  expect(
    convertBlockChoice(
      p,
      'p',
      { type: 'ordered-list' },
      { resetContent: true },
    )[0],
  ).toMatchObject({ items: [{ html: '' }] })
})
