import type { ClipboardEvent } from 'react'

import { isBlockEmpty } from '@/model/blockModel'
import type { BlockEditorModel } from '../../useBlockEditorModel'
import type { ImagePlacementTarget } from '../imagePlacement'
import type { ImageOperationAnchor } from '../useEditorImageUpload'
import {
  getRangeInEditable,
  htmlAfterRange,
  htmlBeforeRange,
} from './pasteDom'

export const getImagePasteTarget = (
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
      selectedBlocks[0].type !== 'extension' &&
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
        selectedBlocks[0].type === 'extension' ||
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
