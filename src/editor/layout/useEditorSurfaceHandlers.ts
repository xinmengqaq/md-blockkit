import { isHostContent } from '../hostContent'
import {
  useCallback,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { useBlockDragReorder } from '../selection/useBlockDragReorder'
import { useBlockSelectionDrag } from '../selection/useBlockSelectionDrag'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import type { BlockEditorModel } from '../useBlockEditorModel'

type UseEditorSurfaceHandlersOptions = {
  model: BlockEditorModel
  interactions: BlockEditorInteractions
  selectedImage: { clear: () => void }
  readOnly: boolean
  disabled: boolean
}

export const useEditorSurfaceHandlers = ({
  model,
  interactions,
  selectedImage,
  readOnly,
  disabled,
}: UseEditorSurfaceHandlersOptions) => {
  const {
    dismissContextMenu,
    editorKeyDown,
    handleContextMenu,
    isContextMenuOpen,
  } = interactions
  const focusBlankBlockArea = useCallback(
    (target: HTMLElement) => {
      if (readOnly || disabled || model.moveState) return
      const content = target.closest<HTMLElement>(
        '.block-editor__block-content',
      )
      if (!content) return
      if (
        target.closest(
          '[data-editor-input], .block-editor__code, .block-editor__image, .block-editor__table-wrap, details, [data-details-inner-id]',
        )
      ) {
        return
      }
      const blockElement = content.closest<HTMLElement>('[data-block-id]')
      const blockId = blockElement?.dataset.blockId
      if (!blockId) return
      const list = content.querySelector('.block-editor__list')
      const item = target.closest<HTMLElement>('[data-list-item-id]')
      if (list && !item) return
      const editable = item
        ? item.querySelector<HTMLElement>('[data-editor-input]')
        : content.querySelector<HTMLElement>('[data-editor-input]')
      if (!editable) return
      const offset = editable.textContent?.length ?? 0
      const itemId = item?.dataset.listItemId
      model.focusBlock(blockId, itemId ? { offset, itemId } : { offset })
    },
    [disabled, model, readOnly],
  )
  const selectionDrag = useBlockSelectionDrag(
    !readOnly && !disabled,
    focusBlankBlockArea,
  )
  const blockDrag = useBlockDragReorder({
    enabled: !readOnly && !disabled && !model.moveState,
    blocksRef: model.blocksRef,
    selectedBlockIds: model.selectedBlockIds,
    tailDraftId: model.tailDraftId,
    commit: model.commit,
    clearBlockSelection: model.clearBlockSelection,
    discardTailDraft: model.discardTailDraft,
    focusBlock: model.focusBlock,
    onActivate: () => {
      model.setToolbarBlockId(null)
      model.closeInsertMenu(false)
      model.closeSlashMenu()
      selectedImage.clear()
      dismissContextMenu()
      model.setShortcutDrawerOpen(false)
    },
  })

  const applyDraggedSelection = (blockIds: string[] | null | undefined) => {
    if (!blockIds) return
    model.setToolbarBlockId(null)
    model.closeInsertMenu(false)
    model.closeSlashMenu()
    selectedImage.clear()
    dismissContextMenu()
    model.selectBlocks(blockIds, blockIds.at(-1) ?? null)
  }

  const handlers = {
    onBlur: (event: ReactFocusEvent<HTMLDivElement>) => {
      if (model.slashMenu) model.closeSlashMenu()
      const editor = event.currentTarget
      requestAnimationFrame(() => {
        model.handleEditorFocusChange(editor.contains(document.activeElement))
        if (isContextMenuOpen()) return
        const draftId = model.tailDraftId
        if (!draftId) return
        const draftBlock = Array.from(
          editor.querySelectorAll<HTMLElement>('[data-block-id]'),
        ).find((element) => element.dataset.blockId === draftId)
        if (!draftBlock || draftBlock.contains(document.activeElement)) return
        const editable =
          draftBlock.querySelector<HTMLElement>('[data-editor-input]')
        if ((editable?.textContent ?? '').trim() === '') {
          model.discardTailDraft(draftId)
        }
      })
    },
    onClick: (event: ReactMouseEvent<HTMLDivElement>) => {
      if (event.defaultPrevented || readOnly || disabled) return
      if (model.moveState) return
      const target = event.target as Element | null
      const documentSurface =
        event.currentTarget.querySelector<HTMLElement>(
          '.block-editor__document',
        )
      if (!documentSurface) return
      if (target !== event.currentTarget && target !== documentSurface) {
        return
      }
      const lastBlock = documentSurface.querySelector<HTMLElement>(
        '.block-editor__block:last-of-type',
      )
      const lastRect = lastBlock?.getBoundingClientRect()
      if (lastRect && lastRect.height > 0 && event.clientY <= lastRect.bottom) {
        return
      }
      const documentRect = documentSurface.getBoundingClientRect()
      if (
        documentRect.height > 0 &&
        (event.clientY < documentRect.top ||
          event.clientY > documentRect.bottom ||
          event.clientX < documentRect.left ||
          event.clientX > documentRect.right)
      ) {
        return
      }
      const draftId = model.appendTailDraft()
      if (draftId) model.focusBlock(draftId, 'start')
    },
    onClickCapture: (event: ReactMouseEvent<HTMLDivElement>) => {
      if (isHostContent(event.target)) return
      if (blockDrag.consumeClickSuppression()) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      selectionDrag.onClickCapture(event)
    },
    onFocus: () => {
      model.handleEditorFocusChange(true)
    },
    onFocusCapture: (event: ReactFocusEvent<HTMLDivElement>) => {
      if (isHostContent(event.target)) return
      model.breakHistoryGroup()
      const target = event.target as HTMLElement
      const block = target.closest<HTMLElement>('[data-block-id]')
      if (block?.dataset.blockId) {
        model.lastFocusedBlockIdRef.current = block.dataset.blockId
      }
      if (model.slashMenu) {
        const slash = model.slashMenu
        if (block?.dataset.blockId !== slash.blockId) {
          model.closeSlashMenu()
        } else if (slash.itemId) {
          const itemId = target.closest<HTMLElement>('[data-list-item-id]')
            ?.dataset.listItemId
          if (itemId !== slash.itemId) model.closeSlashMenu()
        }
      }
    },
    onContextMenu: (event: ReactMouseEvent<HTMLDivElement>) =>
      !isHostContent(event.target) && handleContextMenu(event),
    onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (isHostContent(event.target)) return
      if (event.defaultPrevented) return
      if (isComposingKeyboardEvent(event.nativeEvent)) return
      if (event.key === 'Escape' && isContextMenuOpen()) {
        // 右键菜单打开时 Esc 先交给菜单/浮层关闭逻辑，不抢先清空块选区。
        return
      }
      if (model.moveState) {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          model.cancelMove()
          return
        }
        if (event.key === 'Enter') {
          event.preventDefault()
          model.confirmMove()
          return
        }
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          model.moveTargetBy(event.key === 'ArrowUp' ? -1 : 1)
          return
        }
      }
      if (event.key === 'Escape' && model.tailDraftId) {
        const target = event.target as HTMLElement
        const blockId = target.closest<HTMLElement>(
          '[data-block-id]',
        )?.dataset.blockId
        if (blockId === model.tailDraftId) {
          event.preventDefault()
          const blocks = model.blocksRef.current
          const index = blocks.findIndex(
            (block) => block.id === model.tailDraftId,
          )
          const previous = index > 0 ? blocks[index - 1] : null
          model.discardTailDraft(model.tailDraftId)
          if (previous) model.focusBlock(previous.id, 'end')
          return
        }
      }
      if (event.key === 'Escape' && model.selectedBlockIds.length) {
        event.preventDefault()
        model.clearBlockSelection()
        return
      }
      editorKeyDown(event)
    },
    onMouseDown: (event: ReactMouseEvent<HTMLDivElement>) => {
      if (isHostContent(event.target)) return
      const target = event.target as HTMLElement
      if (target.closest('.block-editor__slash-menu')) return
      if (!target.closest('.block-editor__image-toolbar')) {
        model.breakHistoryGroup()
      }
      if (
        model.moveState &&
        !target.closest(
          '.block-editor__drop-target, .block-editor__selection-toolbar',
        )
      ) {
        model.cancelMove()
      }
      if (
        event.button === 0 &&
        model.selectedBlockIds.length &&
        target.closest('[data-editor-input]') &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        model.clearBlockSelection()
      }
    },
    onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => {
      blockDrag.onPointerCancel(event)
      selectionDrag.onPointerCancel()
    },
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (isHostContent(event.target)) return
      if (
        (event.target as HTMLElement).closest('.block-editor__slash-menu')
      ) {
        return
      }
      if (
        !(event.target as HTMLElement).closest('.block-editor__image-toolbar')
      ) {
        model.breakHistoryGroup()
      }
      if (blockDrag.onPointerDown(event)) return
      if (selectionDrag.onPointerDown(event)) model.clearBlockSelection()
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      blockDrag.onPointerMove(event)
      applyDraggedSelection(selectionDrag.onPointerMove(event))
    },
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => {
      blockDrag.onPointerUp(event)
      applyDraggedSelection(selectionDrag.onPointerUp(event))
    },
  }

  return {
    blockDrag,
    selectionDrag,
    handlers,
  }
}
