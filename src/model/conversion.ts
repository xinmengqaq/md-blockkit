import { isBlockEmpty } from './predicates'
import type { BlockTypeChoice, EditorBlock } from './types'

export type ConversionDenyReason =
  | 'extension-content'
  | 'table-content'
  | 'image-content'
  | 'table-target'
  | 'divider-target'
  | 'details-content'
  | 'details-target'

export type ConversionSupport =
  | { allowed: true }
  | { allowed: false; reason: ConversionDenyReason }

// 菜单、命令和批量转换共用同一份内容保留规则，避免入口可用但执行时静默清空内容。
export const canConvertBlock = (
  block: EditorBlock,
  choice: BlockTypeChoice,
): ConversionSupport => {
  if (block.type === 'extension') return { allowed: false, reason: 'extension-content' }
  if (block.type === choice.type) {
    return { allowed: true }
  }
  if (block.type === 'details') {
    return isBlockEmpty(block)
      ? { allowed: true }
      : { allowed: false, reason: 'details-content' }
  }
  if (choice.type === 'details') {
    return isBlockEmpty(block)
      ? { allowed: true }
      : { allowed: false, reason: 'details-target' }
  }
  if (choice.type === 'table') {
    return isBlockEmpty(block)
      ? { allowed: true }
      : { allowed: false, reason: 'table-target' }
  }
  if (choice.type === 'divider') {
    return isBlockEmpty(block)
      ? { allowed: true }
      : { allowed: false, reason: 'divider-target' }
  }
  if (block.type === 'table') {
    return { allowed: false, reason: 'table-content' }
  }
  if (block.type === 'image' && !isBlockEmpty(block)) {
    return { allowed: false, reason: 'image-content' }
  }
  return { allowed: true }
}


export const canConvertSelectedBlocks = (
  blocks: EditorBlock[],
  selectedIds: string[],
  choice: BlockTypeChoice,
): ConversionSupport => {
  const selected = new Set(selectedIds)
  const targets = blocks.filter((block) => selected.has(block.id))
  if (!targets.length) return { allowed: true }
  for (const block of targets) {
    const support = canConvertBlock(block, choice)
    if (!support.allowed) return support
  }
  return { allowed: true }
}
