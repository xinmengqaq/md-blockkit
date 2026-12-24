import type { ClipboardEvent } from 'react'

import type { BlockEditorModel } from '../useBlockEditorModel'
import {
  getClipboardBlocks,
  getClipboardPaste,
  plainTextToInlineHtml,
  type ClipboardPaste,
} from './clipboard'
import { getClipboardImageFiles } from './imageFilePolicy'
import type { ImagePlacementTarget } from './imagePlacement'
import type { ImageOperationAnchor } from './useEditorImageUpload'
import { pasteIntoDetailsEditable } from './paste/detailsPaste'
import {
  getRangeInEditable,
  htmlAfterRange,
  htmlBeforeRange,
  insertInlineHtml,
} from './paste/pasteDom'
import {
  insertBlocksAfter,
  mergePastedAtCaret,
  replaceSelectedBlocks,
} from './paste/pasteModel'
import { getImagePasteTarget } from './paste/imagePasteTarget'

export {
  insertBlocksAfter,
  replaceSelectedBlocks,
} from './paste/pasteModel'

const getBlockId = (target: HTMLElement) =>
  target.closest<HTMLElement>('[data-block-id]')?.dataset.blockId

const pasteIntoEditable = (
  event: ClipboardEvent<HTMLDivElement>,
  model: BlockEditorModel,
  editable: HTMLElement,
  paste: ClipboardPaste,
) => {
  const range = getRangeInEditable(editable)
  if (!range) return false
  const blockId =
    editable.closest<HTMLElement>('[data-block-id]')?.dataset.blockId
  const block = model.blocksRef.current.find((item) => item.id === blockId)

  if (paste.inlineHtml !== null) {
    event.preventDefault()
    return insertInlineHtml(editable, range, paste.inlineHtml)
  }

  if (!block || !blockId) return false
  if (
    block.type !== 'paragraph' &&
    block.type !== 'heading' &&
    block.type !== 'quote'
  ) {
    return false
  }

  event.preventDefault()
  const result = mergePastedAtCaret(
    model.blocksRef.current,
    blockId,
    htmlBeforeRange(editable, range),
    htmlAfterRange(editable, range),
    paste.blocks,
  )
  if (!result) return false
  model.commit(result.blocks)
  model.focusBlock(result.focus.blockId, result.focus.position)
  return true
}

const pasteIntoCells = (
  event: ClipboardEvent<HTMLDivElement>,
  editable: HTMLElement,
  paste: ClipboardPaste,
) => {
  const range = getRangeInEditable(editable)
  if (!range) return false
  const html =
    paste.inlineHtml ??
    (paste.plainText.trim() ? plainTextToInlineHtml(paste.plainText) : null)
  if (html === null) {
    event.preventDefault()
    return false
  }
  event.preventDefault()
  return insertInlineHtml(editable, range, html)
}

const createLegacyPasteHandler = (
  model: BlockEditorModel,
  readOnly: boolean,
  disabled: boolean,
) => {
  return (event: ClipboardEvent<HTMLDivElement>) => {
    if (readOnly || disabled) return
    const target = event.target as HTMLElement
    const selection = window.getSelection()
    const editorInput = target.closest<HTMLElement>('[data-editor-input]')
    if (
      editorInput &&
      selection &&
      !selection.isCollapsed &&
      editorInput.contains(selection.anchorNode)
    ) {
      return
    }
    const blockId = getBlockId(target)
    if (!blockId) return
    const pasted = getClipboardBlocks(event.clipboardData)
    if (!pasted.length) return
    event.preventDefault()
    insertBlocksAfter(model, blockId, pasted)
  }
}

export type ImagePasteHandlers = {
  pasteImages?: (
    files: File[],
    target: ImagePlacementTarget,
    anchor?: ImageOperationAnchor,
  ) => void
  onImagePasteRejected?: () => void
}

export const createPasteBlocksHandler = (
  model: BlockEditorModel,
  readOnly: boolean,
  disabled: boolean,
  legacyPaste: boolean,
  legacyImageFlow: boolean,
  handlers: ImagePasteHandlers = {},
) => {
  return (event: ClipboardEvent<HTMLDivElement>) => {
    if (readOnly || disabled) return
    const target = event.target as HTMLElement
    if (target.closest('textarea, input, .block-editor__code')) return
    if (target.closest('[data-details-summary-input]')) {
      event.preventDefault()
      const text = event.clipboardData.getData('text/plain').replace(/[\r\n]+/g, ' ')
      if (text) document.execCommand('insertText', false, text)
      return
    }
    const imageFiles = getClipboardImageFiles(event.clipboardData)
    if (imageFiles.length) {
      event.preventDefault()
      if (legacyImageFlow) {
        handlers.onImagePasteRejected?.()
        return
      }
      const target = getImagePasteTarget(event, model)
      if (!target) return
      handlers.pasteImages?.(imageFiles, target.target, target.anchor)
      return
    }

    if (legacyPaste && !target.closest('[data-table-cell-input]')) {
      createLegacyPasteHandler(model, readOnly, disabled)(event)
      return
    }

    const paste = getClipboardPaste(event.clipboardData)
    if (!paste.blocks.length && !paste.inlineHtml) return

    const tableCell = target.closest<HTMLElement>('[data-table-cell-input]')
    if (tableCell) {
      pasteIntoCells(event, tableCell, paste)
      return
    }

    if (model.selectedBlockIds.length) {
      event.preventDefault()
      replaceSelectedBlocks(model, paste.blocks)
      return
    }

    const editable = target.closest<HTMLElement>('[data-editor-input]')
    if (editable?.closest('[data-details-inner-id]')) {
      pasteIntoDetailsEditable(event, model, editable, paste)
      return
    }
    if (editable && pasteIntoEditable(event, model, editable, paste)) return

    const blockId = getBlockId(target)
    if (!blockId) return
    event.preventDefault()
    insertBlocksAfter(model, blockId, paste.blocks)
  }
}
