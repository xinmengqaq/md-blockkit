import type { ClipboardEvent } from 'react'

import { createParagraphBlock, getPlainTextFromHtml, isBlockEmpty } from '@/model/blockModel'
import type { EditorBlock, TextBlock } from '@/model/types'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { BlockFocusPosition } from '../selection/useBlockFocus'
import { pointAtOffset } from '../selection/selectionRange'
import {
  getClipboardBlocks,
  getClipboardPaste,
  plainTextToInlineHtml,
  type ClipboardPaste,
} from './clipboard'
import { getClipboardImageFiles } from './imageFilePolicy'
import type { ImagePlacementTarget } from './imagePlacement'
import type { ImageOperationAnchor } from './useEditorImageUpload'

const getRangeInEditable = (editable: HTMLElement) => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (
    !editable.contains(range.startContainer) ||
    !editable.contains(range.endContainer)
  ) {
    return null
  }
  return range
}

const fragmentToHtml = (fragment: DocumentFragment) => {
  const container = document.createElement('div')
  container.append(fragment)
  return container.innerHTML
}

const htmlBeforeRange = (editable: HTMLElement, range: Range) => {
  const before = range.cloneRange()
  before.selectNodeContents(editable)
  before.setEnd(range.startContainer, range.startOffset)
  return fragmentToHtml(before.cloneContents())
}

const htmlAfterRange = (editable: HTMLElement, range: Range) => {
  const after = range.cloneRange()
  after.selectNodeContents(editable)
  after.setStart(range.endContainer, range.endOffset)
  return fragmentToHtml(after.cloneContents())
}

const selectAfterNode = (editable: HTMLElement, node: Node) => {
  const before = document.createRange()
  before.selectNodeContents(editable)
  before.setEndAfter(node)
  const offset = before.toString().length
  const point = pointAtOffset(editable, offset)
  const range = document.createRange()
  range.setStart(point.node, point.offset)
  range.collapse(true)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

// 只替换可编辑区域内的一段内容；dispatch 一次 input，交给块自己的提交路径，
// 避免粘贴和输入各提交一次。inputType 让块能区分粘贴与打字。
const insertInlineHtml = (
  editable: HTMLElement,
  range: Range,
  html: string,
) => {
  const fragment = range.createContextualFragment(html)
  if (!fragment.childNodes.length) return false
  const lastNode = fragment.lastChild
  range.deleteContents()
  range.insertNode(fragment)
  if (lastNode) {
    selectAfterNode(editable, lastNode)
  } else {
    range.collapse(false)
  }
  const inputEvent =
    typeof InputEvent === 'function'
      ? new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })
      : new Event('input', { bubbles: true })
  editable.dispatchEvent(inputEvent)
  return true
}

const isTextBlock = (
  block: EditorBlock,
): block is TextBlock | Extract<EditorBlock, { type: 'heading' }> =>
  block.type === 'paragraph' ||
  block.type === 'heading' ||
  block.type === 'quote'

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

const pasteIntoDetailsEditable = (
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

const getBlockId = (target: HTMLElement) =>
  target.closest<HTMLElement>('[data-block-id]')?.dataset.blockId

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

const mergePastedAtCaret = (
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

const getImagePasteTarget = (
  event: ClipboardEvent<HTMLDivElement>,
  model: BlockEditorModel,
): { target: ImagePlacementTarget; anchor: ImageOperationAnchor } | null => {
  const targetElement = event.target as HTMLElement | null
  const editorRoot = targetElement?.closest<HTMLElement>('.block-editor')
  if (!targetElement || !editorRoot) return null
  if (targetElement.closest('[data-details-inner-id]')) return null
  if (model.selectedBlockIds.length) {
    const selectedBlocks = model.blocksRef.current.filter((block) =>
      model.selectedBlockIds.includes(block.id),
    )
    if (selectedBlocks.length > 1) {
      return {
        target: {
          kind: 'replace-blocks',
          blockIds: selectedBlocks.map((block) => block.id),
        },
        anchor: { blockId: selectedBlocks[0].id },
      }
    }
    if (
      selectedBlocks.length === 1 &&
      selectedBlocks[0].type !== 'image' &&
      selectedBlocks[0].type !== 'divider'
    ) {
      return {
        target: { kind: 'replace-blocks', blockIds: [selectedBlocks[0].id] },
        anchor: { blockId: selectedBlocks[0].id },
      }
    }
    if (
      selectedBlocks.length === 1 &&
      (selectedBlocks[0].type === 'image' ||
        selectedBlocks[0].type === 'divider')
    ) {
      return {
        target: {
          kind: 'block',
          blockId: selectedBlocks[0].id,
          position: 'after',
        },
        anchor: { blockId: selectedBlocks[0].id },
      }
    }
  }
  let blockElement = targetElement.closest<HTMLElement>('[data-block-id]')
  if (!blockElement) {
    const selection = window.getSelection()
    const anchorNode = selection?.anchorNode
    if (anchorNode) {
      const anchorElement =
        anchorNode instanceof HTMLElement
          ? anchorNode
          : anchorNode.parentElement
      const candidate = anchorElement?.closest<HTMLElement>('[data-block-id]')
      if (candidate && editorRoot.contains(candidate)) blockElement = candidate
    }
  }
  if (!blockElement) return null
  const blockId = blockElement.dataset.blockId
  if (!blockId) return null
  const block = model.blocksRef.current.find((item) => item.id === blockId)
  if (!block) return null
  const anchor: ImageOperationAnchor = { blockId }

  if (
    targetElement.closest('.block-editor__code') ||
    targetElement.closest('[data-table-cell-input]') ||
    targetElement.closest('.block-editor__table')
  ) {
    return {
      target: { kind: 'block', blockId, position: 'after' },
      anchor,
    }
  }

  let editable = targetElement.closest<HTMLElement>('[data-editor-input]')
  if (!editable) {
    const selection = window.getSelection()
    const anchorNode = selection?.anchorNode
    const anchorElement =
      anchorNode instanceof HTMLElement
        ? anchorNode
        : anchorNode?.parentElement
    const candidate = anchorElement?.closest<HTMLElement>('[data-editor-input]')
    if (candidate && blockElement.contains(candidate)) editable = candidate
  }
  const editableBlockId =
    editable?.closest<HTMLElement>('[data-block-id]')?.dataset.blockId
  if (
    editable &&
    editableBlockId === blockId &&
    (block.type === 'paragraph' ||
      block.type === 'heading' ||
      block.type === 'quote')
  ) {
    if (isBlockEmpty(block)) {
      return {
        target: {
          kind: 'text-split',
          blockId,
          beforeHtml: '',
          afterHtml: '',
          expectedHtml: block.html,
          expectedType: block.type,
        },
        anchor,
      }
    }
    const range = getRangeInEditable(editable)
    if (!range) {
      return {
        target: { kind: 'block', blockId, position: 'after' },
        anchor,
      }
    }
    return {
      target: {
        kind: 'text-split',
        blockId,
        beforeHtml: htmlBeforeRange(editable, range),
        afterHtml: htmlAfterRange(editable, range),
        expectedHtml: block.html,
        expectedType: block.type,
      },
      anchor,
    }
  }

  return {
    target: { kind: 'block', blockId, position: 'after' },
    anchor,
  }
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
