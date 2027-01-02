import { getPlainTextFromHtml } from '@/html/plainText'
import { canConvertBlock } from '../conversion'
import { assertNever } from '@/model/assertNever'
import { createBlockId } from '@/model/ids'
import {
  createDefaultTableBlock,
  createDetailsBlock,
  createHeadingBlock,
  createListItem,
  createParagraphBlock,
} from '@/model/factories'
import {
  cloneBlockWithNewIds,
  ensureNonEmptyDocument,
} from '@/model/predicates'
import type { BlockType, BlockTypeChoice, EditorBlock } from '@/model/types'

export const insertBlockAfter = (
  blocks: EditorBlock[],
  targetId: string,
  block: EditorBlock,
) => {
  const index = blocks.findIndex((item) => item.id === targetId)
  if (index < 0) {
    return blocks
  }

  return [...blocks.slice(0, index + 1), block, ...blocks.slice(index + 1)]
}

export const insertBlockBefore = (
  blocks: EditorBlock[],
  targetId: string,
  block: EditorBlock,
) => {
  const index = blocks.findIndex((item) => item.id === targetId)
  if (index < 0) {
    return blocks
  }

  return [...blocks.slice(0, index), block, ...blocks.slice(index)]
}

export const updateBlock = (
  blocks: EditorBlock[],
  blockId: string,
  patch: Partial<EditorBlock>,
) =>
  blocks.map((block) =>
    block.id === blockId ? ({ ...block, ...patch } as EditorBlock) : block,
  )

export const removeBlock = (blocks: EditorBlock[], blockId: string) =>
  ensureNonEmptyDocument(blocks.filter((block) => block.id !== blockId))

// 相邻普通段落合并：保留前一个块的 ID 和两侧原始 HTML
export const mergeParagraphBlocks = (
  blocks: EditorBlock[],
  firstId: string,
  secondId: string,
) => {
  const firstIndex = blocks.findIndex((block) => block.id === firstId)
  const first = blocks[firstIndex]
  const second = blocks[firstIndex + 1]
  if (
    firstIndex < 0 ||
    first?.type !== 'paragraph' ||
    second?.type !== 'paragraph' ||
    second.id !== secondId
  ) {
    return blocks
  }
  return [
    ...blocks.slice(0, firstIndex),
    { ...first, html: `${first.html}${second.html}` },
    ...blocks.slice(firstIndex + 2),
  ]
}

export const moveBlock = (
  blocks: EditorBlock[],
  blockId: string,
  direction: 'up' | 'down',
) => {
  const index = blocks.findIndex((block) => block.id === blockId)
  const nextIndex = direction === 'up' ? index - 1 : index + 1
  if (index < 0 || nextIndex < 0 || nextIndex >= blocks.length) {
    return blocks
  }

  const next = [...blocks]
  ;[next[index], next[nextIndex]] = [next[nextIndex], next[index]]
  return next
}

export const duplicateBlocks = (
  blocks: EditorBlock[],
  blockIds: string[],
): { blocks: EditorBlock[]; copies: EditorBlock[] } => {
  const selected = new Set(blockIds)
  const originals = blocks.filter((block) => selected.has(block.id))
  if (!originals.length) return { blocks, copies: [] }
  const copies = originals.map((block) => cloneBlockWithNewIds(block))
  const lastIndex = blocks.reduce(
    (last, block, index) => (selected.has(block.id) ? index : last),
    -1,
  )
  return {
    blocks: [
      ...blocks.slice(0, lastIndex + 1),
      ...copies,
      ...blocks.slice(lastIndex + 1),
    ],
    copies,
  }
}

export const duplicateBlock = (blocks: EditorBlock[], blockId: string) =>
  duplicateBlocks(blocks, [blockId]).blocks

const escapeHtmlText = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

const codeAsHtml = (code: string) =>
  escapeHtmlText(code).replaceAll('\n', '<br>')

const blockText = (block: EditorBlock): string => {
  switch (block.type) {
    case 'paragraph':
    case 'quote':
    case 'heading':
      return block.html
    case 'code':
      return codeAsHtml(block.code)
    case 'unordered-list':
    case 'ordered-list':
    case 'task-list':
      return block.items.map((item) => item.html).join('<br>')
    case 'image':
      return block.alt ?? block.url
    case 'table':
    case 'extension':
    case 'divider':
      return ''
    case 'details':
      return [block.summaryHtml, ...block.blocks.map(blockText)]
        .filter(Boolean)
        .join('<br>')
    default:
      return assertNever(block)
  }
}

export const createBlockByType = (type: BlockType): EditorBlock => {
  switch (type) {
    case 'paragraph':
      return createParagraphBlock()
    case 'heading':
      return createHeadingBlock(1)
    case 'quote':
      return { ...createParagraphBlock(), type: 'quote' }
    case 'unordered-list':
    case 'ordered-list':
    case 'task-list':
      return {
        id: createBlockId(),
        type,
        items: [
          createListItem('', {
            indent: 0,
            checked: type === 'task-list' ? false : undefined,
          }),
        ],
      }
    case 'code':
      return { id: createBlockId(), type: 'code', code: '' }
    case 'image':
      return {
        id: createBlockId(),
        type: 'image',
        url: '',
        alt: '',
        align: 'left',
        width: 100,
      }
    case 'table':
      return createDefaultTableBlock()
    case 'details':
      return createDetailsBlock()
    case 'divider':
      return { id: createBlockId(), type: 'divider' }
  }
}

export const convertBlockType = (
  blocks: EditorBlock[],
  blockId: string,
  nextType: BlockType,
) =>
  blocks.map((block) => {
    if (block.id !== blockId || block.type === 'extension' || block.type === nextType) {
      return block
    }

    if ('items' in block && (nextType === 'ordered-list' || nextType === 'unordered-list' || nextType === 'task-list')) {
      return {
        ...block,
        type: nextType,
        items: block.items.map(({ checked, ...item }) =>
          nextType === 'task-list' ? { ...item, checked: checked ?? false } : item),
      }
    }
    const html = blockText(block)
    const converted = createBlockByType(nextType)
    if (converted.type === 'paragraph' || converted.type === 'quote') {
      return { ...converted, id: block.id, html }
    }
    if (converted.type === 'heading') {
      return { ...converted, id: block.id, html }
    }
    if (
      converted.type === 'unordered-list' ||
      converted.type === 'ordered-list' ||
      converted.type === 'task-list'
    ) {
      return {
        ...converted,
        id: block.id,
        items: [
          createListItem(html, {
            indent: 0,
            checked: converted.type === 'task-list' ? false : undefined,
          }),
        ],
      }
    }
    if (converted.type === 'code') {
      return { ...converted, id: block.id, code: getPlainTextFromHtml(html) }
    }
    return { ...converted, id: block.id }
  })


export const resetBlockToChoice = (
  blocks: EditorBlock[],
  blockId: string,
  choice: BlockTypeChoice,
): EditorBlock[] => {
  const index = blocks.findIndex((block) => block.id === blockId)
  if (index < 0 || blocks[index].type === 'extension') return blocks
  const empty = createBlockByType(choice.type)
  const target: EditorBlock =
    empty.type === 'heading'
      ? { ...empty, level: choice.level ?? 1 }
      : empty
  const next = { ...target, id: blockId } as EditorBlock
  return [...blocks.slice(0, index), next, ...blocks.slice(index + 1)]
}

export const convertBlockChoice = (
  blocks: EditorBlock[],
  blockId: string,
  choice: BlockTypeChoice,
  options?: { resetContent?: boolean },
) => {
  const source = blocks.find((block) => block.id === blockId)
  if (!source || source.type === 'extension') return blocks
  if (options?.resetContent && source.type === 'paragraph') {
    const empty = choice.type === 'heading'
      ? createHeadingBlock(choice.level ?? 1)
      : createBlockByType(choice.type)
    return blocks.map((block) => block === source ? { ...empty, id: blockId } : block)
  }
  if (!canConvertBlock(source, choice).allowed) return blocks
  let next = convertBlockType(blocks, blockId, choice.type)
  if (choice.type === 'heading' && choice.level) {
    next = updateBlock(next, blockId, { level: choice.level })
  }
  return next
}
