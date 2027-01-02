import { getPlainTextFromHtml, isBlockEmpty } from '@/model/blockModel'
import type { EditorBlock } from '@/model/types'
import { measureSlashAnchorRect } from './slashMenuDom'
import type { SlashMenuAnchorRect } from './slashMenuTypes'

export const SLASH_MENU_HISTORY_MERGE_WINDOW_MS = Number.POSITIVE_INFINITY

const textBlockTypes = new Set([
  'paragraph',
  'heading',
  'quote',
])

const listBlockTypes = new Set([
  'unordered-list',
  'ordered-list',
  'task-list',
])

const slashTriggerBlockTypes = new Set([
  ...textBlockTypes,
  ...listBlockTypes,
])

export type SlashTriggerTarget = {
  blockId: string
  itemId: string | null
  historyKey: string
  editable: HTMLElement
  block: EditorBlock
}

export const isSlashTriggerBlockType = (block: EditorBlock) =>
  slashTriggerBlockTypes.has(block.type)

const plainText = (html: string) => getPlainTextFromHtml(html).trim()

export const isSlashOnlyBlock = (
  block: EditorBlock,
  itemId: string | null,
): boolean => {
  if (textBlockTypes.has(block.type)) {
    return (
      plainText(
        (block as Extract<EditorBlock, { html: string }>).html,
      ) === '/'
    )
  }
  if (listBlockTypes.has(block.type) && itemId && 'items' in block) {
    let triggered = false
    for (const item of block.items) {
      const text = plainText(item.html)
      if (item.id === itemId) {
        if (text !== '/') return false
        triggered = true
      } else if (text !== '') {
        return false
      }
    }
    return triggered
  }
  return false
}

// 仅从触发时的真实键盘输入事件确认：排除粘贴、拖放、撤销和输入法组合。
export const resolveSlashTriggerTarget = (
  editor: HTMLElement | null,
  eventTarget: EventTarget | null,
  blocks: readonly EditorBlock[],
): SlashTriggerTarget | null => {
  if (!editor || !(eventTarget instanceof Element)) return null
  const editable = eventTarget.closest<HTMLElement>('[data-editor-input]')
  if (!editable || !editor.contains(editable)) return null
  if (
    editable.closest(
      '.block-editor__details, [data-details-summary-input], [data-details-inner-id]',
    )
  ) {
    return null
  }
  if (
    editable.closest(
      '.block-editor__code, .block-editor__code-textarea, .block-editor__table',
    ) ||
    editable.matches('[data-table-cell-input]')
  ) {
    return null
  }
  const blockElement = editable.closest<HTMLElement>('[data-block-id]')
  const blockId = blockElement?.dataset.blockId
  if (!blockId || !blockElement || !editor.contains(blockElement)) {
    return null
  }
  const block = blocks.find((current) => current.id === blockId)
  if (!block || !isSlashTriggerBlockType(block)) return null
  if (!isBlockEmpty(block)) return null

  let itemId: string | null = null
  if (listBlockTypes.has(block.type)) {
    if (!('items' in block)) return null
    const itemElement = editable.closest<HTMLElement>('[data-list-item-id]')
    itemId = itemElement?.dataset.listItemId ?? null
    if (!itemId || !block.items.some((item) => item.id === itemId)) {
      return null
    }
  }
  return {
    blockId,
    itemId,
    historyKey: itemId ? `${blockId}:item:${itemId}` : `${blockId}:text`,
    editable,
    block,
  }
}

// 捕获阶段打开菜单时块内容可能尚未提交 `/`，空态与仅含 `/` 都视为仍处于触发块内。
export const isSlashMenuBlockState = (
  block: EditorBlock,
  itemId: string | null,
): boolean => isBlockEmpty(block) || isSlashOnlyBlock(block, itemId)

// 空块只在打开菜单当次内容版本尚未提交时合法；提交过 `/` 后又变回空块（如撤销、删除）
// 必须失效，避免菜单留在已被清空的块上。
export const isSlashMenuBlockValid = (
  block: EditorBlock,
  itemId: string | null,
  openedContentRevision: number,
  currentContentRevision: number,
): boolean =>
  isSlashOnlyBlock(block, itemId) ||
  (openedContentRevision === currentContentRevision &&
    isSlashMenuBlockState(block, itemId))

const visibleEditableText = (editable: HTMLElement) =>
  (editable.textContent ?? '').replaceAll('\u00a0', ' ').trim()

export const isSlashOnlyEditable = (editable: HTMLElement) =>
  visibleEditableText(editable) === '/'

export const clearSlashFromBlock = (
  blocks: EditorBlock[],
  blockId: string,
  itemId: string | null,
): EditorBlock[] => {
  let changed = false
  const next = blocks.map((block) => {
    if (block.id !== blockId) return block
    if (textBlockTypes.has(block.type)) {
      const html = (block as Extract<EditorBlock, { html: string }>).html
      if (!html) return block
      changed = true
      return { ...block, html: '' } as EditorBlock
    }
    if (itemId && listBlockTypes.has(block.type) && 'items' in block) {
      let itemChanged = false
      const items = block.items.map((item) => {
        if (item.id !== itemId || !item.html) return item
        itemChanged = true
        return { ...item, html: '' }
      })
      if (!itemChanged) return block
      changed = true
      return { ...block, items } as EditorBlock
    }
    return block
  })
  return changed ? next : blocks
}

export const measureSlashMenuAnchor = (
  editor: HTMLElement | null,
  blockId: string,
  itemId: string | null,
  editable?: HTMLElement | null,
): SlashMenuAnchorRect | null =>
  measureSlashAnchorRect(editor, blockId, itemId, editable)
