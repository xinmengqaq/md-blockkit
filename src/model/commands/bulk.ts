import { assertNever } from '@/model/assertNever'
import type { BlockTypeChoice, EditorBlock } from '@/model/types'
import { ensureNonEmptyDocument } from '@/model/predicates'
import { convertBlockChoice } from './document'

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
    case 'extension':
    case 'divider':
      return block
    case 'details':
      return {
        ...block,
        summaryHtml: wrap(block.summaryHtml, tag),
        blocks: block.blocks.map((child) => applyToBlock(child, tag)),
      }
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

export const convertSelectedBlocks = (
  blocks: EditorBlock[],
  selectedIds: string[],
  choice: BlockTypeChoice,
) =>
  selectedIds.reduce(
    (current, blockId) => convertBlockChoice(current, blockId, choice),
    blocks,
  )

export const convertSelectedBlocksToParagraph = (
  blocks: EditorBlock[],
  selectedIds: string[],
) => convertSelectedBlocks(blocks, selectedIds, { type: 'paragraph' })

export const moveSelectedBlocksToTarget = (
  blocks: EditorBlock[],
  selectedIds: string[],
  targetBoundary: number,
) => {
  const selected = new Set(selectedIds)
  const selectedBlocks = blocks.filter((block) => selected.has(block.id))
  if (!selectedBlocks.length) return blocks
  const remaining = blocks.filter((block) => !selected.has(block.id))
  const bounded = Math.max(0, Math.min(targetBoundary, blocks.length))
  const insertAt = blocks
    .slice(0, bounded)
    .filter((block) => !selected.has(block.id)).length
  const next = [
    ...remaining.slice(0, insertAt),
    ...selectedBlocks,
    ...remaining.slice(insertAt),
  ]
  const same =
    next.length === blocks.length &&
    next.every((block, index) => block === blocks[index])
  return same ? blocks : next
}

export const getMoveTargetBoundaries = (
  blocks: EditorBlock[],
  selectedIds: string[],
) => {
  if (!selectedIds.length || selectedIds.length >= blocks.length) return []
  const boundaries: number[] = []
  const seen = new Set<string>()
  for (let boundary = 0; boundary <= blocks.length; boundary += 1) {
    const moved = moveSelectedBlocksToTarget(blocks, selectedIds, boundary)
    if (moved === blocks) continue
    const key = moved.map((block) => block.id).join('|')
    if (seen.has(key)) continue
    seen.add(key)
    boundaries.push(boundary)
  }
  return boundaries
}

export const formatSelectedBlocks = (
  blocks: EditorBlock[],
  selectedIds: string[],
  tag: BulkInlineFormat,
) =>
  blocks.map((block) =>
    selectedIds.includes(block.id) ? applyToBlock(block, tag) : block,
  )


export const getDeleteFocusTarget = (
  blocks: EditorBlock[],
  selectedIds: string[],
  nextBlocks: EditorBlock[],
) => {
  const selected = new Set(selectedIds)
  const firstIndex = blocks.findIndex((block) => selected.has(block.id))
  if (firstIndex < 0) return null
  let lastIndex = firstIndex
  for (let index = firstIndex; index < blocks.length; index += 1) {
    if (selected.has(blocks[index].id)) lastIndex = index
  }
  const successor = blocks
    .slice(lastIndex + 1)
    .find((block) => !selected.has(block.id))
  const predecessor = blocks
    .slice(0, firstIndex)
    .reverse()
    .find((block) => !selected.has(block.id))
  const target = successor ?? predecessor ?? nextBlocks[0]
  if (!target) return null
  const selectOnly =
    target.type === 'image' ||
    target.type === 'extension' ||
    target.type === 'divider' ||
    target.type === 'details'
  return {
    blockId: target.id,
    position: successor || !predecessor ? ('start' as const) : ('end' as const),
    selectOnly,
  }
}
