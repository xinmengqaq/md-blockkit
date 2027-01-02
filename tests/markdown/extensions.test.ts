import { describe, expect, it } from 'vitest'
import { restoreDocument, splitDocument } from '@/markdown/extensions'
import { parseMarkdownToBlocks } from '@/markdown/parseMarkdown'
import {
  serializeBlocksToHtml,
  serializeBlocksToMarkdown,
} from '@/markdown/serializeMarkdown'
import {
  getClipboardBlocks,
  writeBlocksToClipboard,
} from '@/editor/interactions/clipboard'
import { canConvertBlock } from '@/model/conversion'
import type { ExtensionBlock } from '@/model/types'

const card: ExtensionBlock = {
  type: 'extension',
  id: 'card',
  name: 'review',
  data: 'private',
}

describe('宿主扩展数据', () => {
  it('保留原始换行与列表符号，恢复连续扩展的顺序', () => {
    const markdown = '\n* a\n* b\n\n正文\n'
    const blocks = parseMarkdownToBlocks(markdown)
    const next = [
      blocks[0],
      card,
      { ...card, id: 'two', data: 'second' },
      blocks[1],
    ]
    const saved = splitDocument(next, { markdown, blocks })
    expect(saved.markdown).toBe(markdown)
    expect(serializeBlocksToMarkdown(next)).toBe(
      serializeBlocksToMarkdown(blocks),
    )
    expect(serializeBlocksToHtml(next)).toBe(serializeBlocksToHtml(blocks))
    const restored = restoreDocument(saved.markdown, saved.entries)
    expect(restored.map((b) => b.type)).toEqual([
      'unordered-list',
      'extension',
      'extension',
      'paragraph',
    ])
    expect(splitDocument(restored).entries).toEqual(saved.entries)
  })
  it('相邻列表不合并，外部改稿后无法匹配的卡片保留在文末', () => {
    const saved = splitDocument([
      ...parseMarkdownToBlocks('- a'),
      card,
      ...parseMarkdownToBlocks('- b'),
    ])
    expect(restoreDocument(saved.markdown, saved.entries)).toHaveLength(3)
    const changed = restoreDocument('- c\n\n- b', saved.entries)
    expect(changed.at(-1)).toMatchObject({
      type: 'extension',
      unplaced: true,
      data: 'private',
    })
    expect(splitDocument(changed).entries[0].offset).toBeNull()
  })
  it('只有扩展时正文为空，不能转换清空扩展', () => {
    const saved = splitDocument([card])
    expect(saved.markdown).toBe('')
    expect(restoreDocument('', saved.entries)).toHaveLength(1)
    expect(canConvertBlock(card, { type: 'paragraph' }).allowed).toBe(false)
  })
  it('不能只复制混合选区中的正文；实例标识匹配时复制出新块', async () => {
    const blocks = [...parseMarkdownToBlocks('正文'), card]
    expect(await writeBlocksToClipboard(blocks)).toBe(false)
    const source = {
      types: ['text/html'],
      getData: () => '<div data-mbk-copy="local"><p>正文</p></div>',
    }
    const copied = getClipboardBlocks(source, { token: 'local', blocks })
    expect(copied[1]).toMatchObject({ type: 'extension', data: 'private' })
    expect(copied[1].id).not.toBe(card.id)
    expect(getClipboardBlocks(source, { token: 'other', blocks })).toHaveLength(
      1,
    )
  })
})
