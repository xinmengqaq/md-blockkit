import type { ClipboardEvent } from 'react'

import type { EditorBlock } from '@/model/types'
import type { BlockEditorModel } from '../../useBlockEditorModel'
import type { ClipboardPaste } from '../clipboard'
import {
  getRangeInEditable,
  htmlAfterRange,
  htmlBeforeRange,
  insertInlineHtml,
} from './pasteDom'
import { isTextBlock, mergePastedAtCaret } from './pasteModel'

const updateDetailsBlock = (
  blocks: EditorBlock[],
  detailsId: string,
  updater: (
    details: Extract<EditorBlock, { type: 'details' }>,
  ) => EditorBlock,
): EditorBlock[] | null => {
  let changed = false
  const next = blocks.map((block) => {
    if (block.type === 'details' && block.id === detailsId) {
      const updated = updater(block)
      if (updated !== block) changed = true
      return updated
    }
    if (block.type !== 'details') return block
    const nested = updateDetailsBlock(block.blocks, detailsId, updater)
    if (!nested) return block
    changed = true
    return { ...block, blocks: nested }
  })
  return changed ? next : null
}

const focusDetailsInnerBlock = (
  model: BlockEditorModel,
  blockId: string,
) => {
  requestAnimationFrame(() => {
    const editor = model.editorRef.current
    const target = Array.from(
      editor?.querySelectorAll<HTMLElement>('[data-details-inner-id]') ?? [],
    ).find((element) => element.dataset.detailsInnerId === blockId)
    target?.querySelector<HTMLElement>('[data-editor-input]')?.focus()
  })
}

const findDetailsBlock = (
  blocks: EditorBlock[],
  detailsId: string,
): Extract<EditorBlock, { type: 'details' }> | null => {
  for (const block of blocks) {
    if (block.type !== 'details') continue
    if (block.id === detailsId) return block
    const nested = findDetailsBlock(block.blocks, detailsId)
    if (nested) return nested
  }
  return null
}

export const pasteIntoDetailsEditable = (
  event: ClipboardEvent<HTMLDivElement>,
  model: BlockEditorModel,
  editable: HTMLElement,
  paste: ClipboardPaste,
) => {
  const wrapper = editable.closest<HTMLElement>('[data-details-inner-id]')
  const innerId = wrapper?.dataset.detailsInnerId
  const detailsId = wrapper?.closest<HTMLElement>('[data-details-block-id]')
    ?.dataset.detailsBlockId
  if (!wrapper || !innerId || !detailsId) return
  const range = getRangeInEditable(editable)
  if (!range) return
  if (paste.inlineHtml !== null) {
    event.preventDefault()
    insertInlineHtml(editable, range, paste.inlineHtml)
    return
  }
  const detailsArea = findDetailsBlock(model.blocksRef.current, detailsId)
  if (!detailsArea) return
  const innerBlock = detailsArea.blocks.find((block) => block.id === innerId)
  if (!innerBlock || !isTextBlock(innerBlock)) {
    event.preventDefault()
    return
  }
  const result = mergePastedAtCaret(
    detailsArea.blocks,
    innerId,
    htmlBeforeRange(editable, range),
    htmlAfterRange(editable, range),
    paste.blocks,
  )
  event.preventDefault()
  if (!result) return
  const nextBlocks = updateDetailsBlock(
    model.blocksRef.current,
    detailsId,
    (current) => ({ ...current, blocks: result.blocks }),
  )
  if (!nextBlocks) return
  model.commit(nextBlocks)
  focusDetailsInnerBlock(model, result.focus.blockId)
}
