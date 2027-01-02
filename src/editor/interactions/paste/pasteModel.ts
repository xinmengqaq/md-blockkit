import { createParagraphBlock, getPlainTextFromHtml } from '@/model/blockModel'
import type { EditorBlock, TextBlock } from '@/model/types'
import type { BlockEditorModel } from '../../useBlockEditorModel'
import type { BlockFocusPosition } from '../../selection/useBlockFocus'

export const isTextBlock = (
  block: EditorBlock,
): block is TextBlock | Extract<EditorBlock, { type: 'heading' }> =>
  block.type === 'paragraph' ||
  block.type === 'heading' ||
  block.type === 'quote'

const focusPastedBlocks = (model: BlockEditorModel, blocks: EditorBlock[]) => {
  const last = blocks.at(-1)
  if (!last) return
  if (isTextBlock(last)) {
    model.focusBlock(last.id, 'end')
    return
  }
  model.focusBlock(blocks[0].id)
}

export const insertBlocksAfter = (
  model: BlockEditorModel,
  blockId: string,
  blocks: EditorBlock[],
) => {
  const current = model.blocksRef.current
  const index = current.findIndex((block) => block.id === blockId)
  if (index < 0 || !blocks.length) return false
  model.commit([
    ...current.slice(0, index + 1),
    ...blocks,
    ...current.slice(index + 1),
  ])
  model.focusBlock(blocks[0].id)
  return true
}

export const replaceSelectedBlocks = (
  model: BlockEditorModel,
  blocks: EditorBlock[],
) => {
  const current = model.blocksRef.current
  const selected = new Set(model.selectedBlockIds)
  const firstIndex = current.findIndex((block) => selected.has(block.id))
  if (firstIndex < 0 || !blocks.length) return false
  const remaining = current.filter((block) => !selected.has(block.id))
  const insertIndex = current
    .slice(0, firstIndex)
    .filter((block) => !selected.has(block.id)).length
  model.commit([
    ...remaining.slice(0, insertIndex),
    ...blocks,
    ...remaining.slice(insertIndex),
  ])
  model.clearBlockSelection()
  focusPastedBlocks(model, blocks)
  return true
}

export const mergePastedAtCaret = (
  current: EditorBlock[],
  blockId: string,
  beforeHtml: string,
  afterHtml: string,
  pasted: EditorBlock[],
) => {
  const index = current.findIndex((block) => block.id === blockId)
  const block = current[index]
  if (index < 0 || !block || !isTextBlock(block)) return null

  const remainingPasted = [...pasted]
  let before: EditorBlock | null = beforeHtml
    ? { ...block, html: beforeHtml }
    : null
  if (before && remainingPasted[0]?.type === 'paragraph') {
    const first = remainingPasted.shift() as TextBlock
    before = { ...before, html: `${beforeHtml}${first.html}` }
  }

  let after: EditorBlock | null = null
  let focus: { blockId: string; position?: BlockFocusPosition } | null = null
  const lastPasted = remainingPasted.at(-1)
  if (afterHtml && lastPasted?.type === 'paragraph') {
    const prefixLength = getPlainTextFromHtml(lastPasted.html).length
    remainingPasted[remainingPasted.length - 1] = {
      ...lastPasted,
      html: `${lastPasted.html}${afterHtml}`,
    }
    focus = { blockId: lastPasted.id, position: { offset: prefixLength } }
  } else if (afterHtml) {
    after = createParagraphBlock(afterHtml)
    focus = { blockId: after.id, position: 'start' }
  }

  const replacement = [
    ...(before ? [before] : []),
    ...remainingPasted,
    ...(after ? [after] : []),
  ]
  if (!replacement.length) return null
  if (!focus) {
    const last = replacement.at(-1)
    if (last && isTextBlock(last)) {
      focus = { blockId: last.id, position: 'end' }
    } else if (remainingPasted[0]) {
      focus = { blockId: remainingPasted[0].id }
    } else if (before) {
      focus = { blockId: before.id, position: 'end' }
    }
  }
  if (!focus) return null

  return {
    blocks: [
      ...current.slice(0, index),
      ...replacement,
      ...current.slice(index + 1),
    ],
    focus,
  }
}
