import { assertNever } from '@/model/assertNever'
import type { EditorBlock } from '@/model/types'
import { ensureNonEmptyDocument } from '@/model/predicates'
import { convertBlockType } from './document'

export type BulkInlineFormat = 'strong' | 'em' | 'u' | 'del' | 'code'

const wrap = (html: string, tag: BulkInlineFormat) =>
  html ? `<${tag}>${html}</${tag}>` : html

const applyToBlock = (
  block: EditorBlock,
  tag: BulkInlineFormat,
): EditorBlock => {
  switch (block.type) {
    case 'paragraph':
    case 'heading':
    case 'quote':
      return { ...block, html: wrap(block.html, tag) }
    case 'unordered-list':
    case 'ordered-list':
    case 'task-list':
      return {
        ...block,
        items: block.items.map((item) => ({
          ...item,
          html: wrap(item.html, tag),
        })),
      }
    case 'table':
      return {
        ...block,
        rows: block.rows.map((row) =>
          row.map((cell) => ({ ...cell, html: wrap(cell.html, tag) })),
        ),
      }
    case 'code':
    case 'image':
    case 'divider':
      return block
    default:
      return assertNever(block)
  }
}

export const removeSelectedBlocks = (
  blocks: EditorBlock[],
  selectedIds: string[],
) =>
  ensureNonEmptyDocument(
    blocks.filter((block) => !selectedIds.includes(block.id)),
  )

export const convertSelectedBlocksToParagraph = (
  blocks: EditorBlock[],
  selectedIds: string[],
) =>
  selectedIds.reduce(
    (current, blockId) => convertBlockType(current, blockId, 'paragraph'),
    blocks,
  )

export const formatSelectedBlocks = (
  blocks: EditorBlock[],
  selectedIds: string[],
  tag: BulkInlineFormat,
) =>
  blocks.map((block) =>
    selectedIds.includes(block.id) ? applyToBlock(block, tag) : block,
  )
