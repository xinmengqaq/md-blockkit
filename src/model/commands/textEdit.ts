import type { EditorBlock } from '../types'

export type BlockPath = readonly number[]

export type BlockTextLocation =
  | { kind: 'block' }
  | { kind: 'list-item'; itemId: string }
  | { kind: 'table-cell'; cellId: string }
  | { kind: 'details-summary' }

const BLOCK_TEXT: BlockTextLocation = { kind: 'block' }

export const findBlockPath = (
  blocks: readonly EditorBlock[],
  blockId: string,
  base: number[] = [],
): number[] | null => {
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]
    if (!block) continue
    if (block.id === blockId) return [...base, index]
    if (block.type === 'details') {
      const nested = findBlockPath(block.blocks, blockId, [...base, index])
      if (nested) return nested
    }
  }
  return null
}

export const getBlockAtPath = (
  blocks: readonly EditorBlock[],
  path: BlockPath,
): EditorBlock | null => {
  if (!path.length) return null
  let current: readonly EditorBlock[] = blocks
  let block: EditorBlock | undefined
  for (let depth = 0; depth < path.length; depth += 1) {
    const index = path[depth]
    if (index === undefined || !Number.isInteger(index) || index < 0) return null
    block = current[index]
    if (!block) return null
    if (depth < path.length - 1) {
      if (block.type !== 'details') return null
      current = block.blocks
    }
  }
  return block ?? null
}

const readBlockText = (
  block: EditorBlock,
  location: BlockTextLocation,
): string | null => {
  switch (location.kind) {
    case 'block':
      if (
        block.type === 'paragraph' ||
        block.type === 'heading' ||
        block.type === 'quote'
      ) {
        return block.html
      }
      if (block.type === 'code') return block.code
      return null
    case 'list-item': {
      if (
        block.type !== 'unordered-list' &&
        block.type !== 'ordered-list' &&
        block.type !== 'task-list'
      ) {
        return null
      }
      return block.items.find((item) => item.id === location.itemId)?.html ?? null
    }
    case 'table-cell': {
      if (block.type !== 'table') return null
      for (const row of block.rows) {
        const cell = row.find((item) => item.id === location.cellId)
        if (cell) return cell.html
      }
      return null
    }
    case 'details-summary':
      return block.type === 'details' ? block.summaryHtml : null
  }
}

const updateBlockText = (
  block: EditorBlock,
  location: BlockTextLocation,
  update: (current: string) => string,
): EditorBlock => {
  const current = readBlockText(block, location)
  if (current === null) return block
  const next = update(current)
  if (next === current) return block

  switch (location.kind) {
    case 'block':
      if (
        block.type === 'paragraph' ||
        block.type === 'heading' ||
        block.type === 'quote'
      ) {
        return { ...block, html: next }
      }
      if (block.type === 'code') return { ...block, code: next }
      return block
    case 'list-item': {
      if (
        block.type !== 'unordered-list' &&
        block.type !== 'ordered-list' &&
        block.type !== 'task-list'
      ) {
        return block
      }
      return {
        ...block,
        items: block.items.map((item) =>
          item.id === location.itemId ? { ...item, html: next } : item,
        ),
      }
    }
    case 'table-cell': {
      if (block.type !== 'table') return block
      return {
        ...block,
        rows: block.rows.map((row) =>
          row.some((cell) => cell.id === location.cellId)
            ? row.map((cell) =>
                cell.id === location.cellId ? { ...cell, html: next } : cell,
              )
            : row,
        ),
      }
    }
    case 'details-summary':
      return block.type === 'details'
        ? { ...block, summaryHtml: next }
        : block
  }
}

const updateBlocksAtPath = (
  blocks: EditorBlock[],
  path: BlockPath,
  depth: number,
  location: BlockTextLocation,
  update: (current: string) => string,
): EditorBlock[] => {
  const index = path[depth]
  if (index === undefined || !Number.isInteger(index) || index < 0) {
    return blocks
  }
  const block = blocks[index]
  if (!block) return blocks

  if (depth === path.length - 1) {
    const nextBlock = updateBlockText(block, location, update)
    if (nextBlock === block) return blocks
    const next = [...blocks]
    next[index] = nextBlock
    return next
  }

  if (block.type !== 'details') return blocks
  const nextChildren = updateBlocksAtPath(
    block.blocks,
    path,
    depth + 1,
    location,
    update,
  )
  if (nextChildren === block.blocks) return blocks
  const next = [...blocks]
  next[index] = { ...block, blocks: nextChildren }
  return next
}

export const readTextAtPath = (
  blocks: readonly EditorBlock[],
  path: BlockPath,
  location: BlockTextLocation = BLOCK_TEXT,
): string | null => {
  const block = getBlockAtPath(blocks, path)
  if (!block) return null
  return readBlockText(block, location)
}

export const updateTextAtPath = (
  blocks: EditorBlock[],
  path: BlockPath,
  location: BlockTextLocation,
  update: string | ((current: string) => string),
): EditorBlock[] => {
  if (!path.length) return blocks
  const apply =
    typeof update === 'function' ? update : () => update
  return updateBlocksAtPath(blocks, path, 0, location, apply)
}
