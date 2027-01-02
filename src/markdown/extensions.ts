import { createBlockId } from '@/model/ids'
import type { EditorBlock, ExtensionBlock } from '@/model/types'
import { parseMarkdownToBlocks } from './parseMarkdown'
import { serializeBlock, serializeSnapshot } from './serializeMarkdown'

/** offset 指向前一段正文末尾；context 用来识别与正文不匹配的旧位置。 */
export type EditorExtensionEntry = {
  name: string
  data: string
  offset: number | null
  context?: string
}

const contextAt = (markdown: string, offset: number) =>
  markdown.slice(Math.max(0, offset - 24), offset) +
  '\0' +
  markdown.slice(offset, offset + 24)

export const splitDocument = (
  blocks: EditorBlock[],
  original?: { markdown: string; blocks: EditorBlock[] },
) => {
  let source = ''
  let count = 0
  const entries: EditorExtensionEntry[] = []
  for (const block of blocks) {
    if (block.type === 'extension') {
      entries.push({
        name: block.name,
        data: block.data,
        offset: block.unplaced ? null : source.length,
      })
    } else {
      if (count++) source += '\n\n'
      source += serializeBlock(block)
    }
  }
  const canonical = source.trim()
  // 只操作扩展时沿用原始源码；偏移始终相对规范化后的正文。
  const markdown =
    original && serializeSnapshot(original.blocks) === canonical
      ? original.markdown
      : canonical
  const leading = source.length - source.trimStart().length
  for (const entry of entries) {
    if (entry.offset === null) continue
    entry.offset = Math.max(
      0,
      Math.min(canonical.length, entry.offset - leading),
    )
    entry.context = contextAt(canonical, entry.offset)
  }
  return { markdown, entries }
}

// 分段解析，避免扩展两侧的列表或引用被 Markdown 合并为一个块。
export const restoreDocument = (
  markdown: string,
  entries?: readonly EditorExtensionEntry[],
) => {
  if (!entries?.length) return parseMarkdownToBlocks(markdown)
  if (
    entries.some(
      (item) =>
        item.context !== undefined &&
        item.offset !== null &&
        contextAt(markdown, item.offset) !== item.context,
    )
  ) {
    const canonical = serializeSnapshot(parseMarkdownToBlocks(markdown))
    if (
      entries.every(
        (item) =>
          item.offset === null ||
          item.context === undefined ||
          contextAt(canonical, item.offset) === item.context,
      )
    )
      markdown = canonical
  }
  const blocks: EditorBlock[] = []
  const unplaced: ExtensionBlock[] = []
  let cursor = 0
  const appendText = (end: number) => {
    const segment = markdown.slice(cursor, end)
    if (segment.trim()) blocks.push(...parseMarkdownToBlocks(segment))
    cursor = end
  }
  for (const { name, data, offset, context } of entries) {
    const block: ExtensionBlock = {
      type: 'extension',
      id: createBlockId(),
      name,
      data,
    }
    if (
      offset === null ||
      !Number.isInteger(offset) ||
      offset < cursor ||
      offset > markdown.length ||
      (offset !== 0 &&
        offset !== markdown.length &&
        !markdown.startsWith('\n\n', offset)) ||
      (context !== undefined && contextAt(markdown, offset) !== context)
    ) {
      unplaced.push({ ...block, unplaced: true })
      continue
    }
    appendText(offset)
    blocks.push(block)
  }
  appendText(markdown.length)
  return blocks.concat(unplaced)
}
