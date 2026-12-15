import { type MouseEvent as ReactMouseEvent, useEffect } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import { useBlockDragReorder } from '../selection/useBlockDragReorder'
import { useBlockSelectionDrag } from '../selection/useBlockSelectionDrag'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { EditorImageUpload } from '../interactions/useEditorImageUpload'
import { useSelectedEditorImage } from '../blocks/image/useSelectedEditorImage'
import type { DocumentEditorProps } from '../types'
import { EditorBlockRow } from './EditorBlockRow'
import { EditorFloatingLayers } from './EditorFloatingLayers'
import { EditorUtilityBar } from '../toolbars/EditorUtilityBar'

const cx = (...classes: Array<string | false | undefined>) =>
  classes.filter(Boolean).join(' ')

type BlockEditorSurfaceProps = Pick<
  DocumentEditorProps,
  'readOnly' | 'disabled' | 'placeholder' | 'className'
> & {
  model: BlockEditorModel
  interactions: BlockEditorInteractions
  imageUpload: EditorImageUpload
}

export const BlockEditorSurface = ({
  readOnly = false,
  disabled = false,
  placeholder = '输入正文',
  className,
  model,
  interactions,
  imageUpload,
}: BlockEditorSurfaceProps) => {
  const selectedImage = useSelectedEditorImage(model.blocks, disabled)
  const selectionDrag = useBlockSelectionDrag(!readOnly && !disabled)
  const {
    clearBlockSelection,
    closeInsertMenu,
    discardTailDraft,
    setShortcutDrawerOpen,
    setToolbarBlockId,
  } = model
  const { dismissTextToolbar } = interactions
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
      selectedImage.clear()
      dismissTextToolbar()
      model.setShortcutDrawerOpen(false)
    },
  })

  useEffect(() => {
    if (!disabled) return
    clearBlockSelection()
    discardTailDraft()
    setToolbarBlockId(null)
    closeInsertMenu(false)
    setShortcutDrawerOpen(false)
    dismissTextToolbar()
  }, [
    clearBlockSelection,
    disabled,
    dismissTextToolbar,
    closeInsertMenu,
    discardTailDraft,
    setShortcutDrawerOpen,
    setToolbarBlockId,
  ])

  const applyDraggedSelection = (blockIds: string[] | null | undefined) => {
    if (!blockIds) return
    model.setToolbarBlockId(null)
    model.closeInsertMenu(false)
    selectedImage.clear()
    dismissTextToolbar()
    model.selectBlocks(blockIds, blockIds.at(-1) ?? null)
  }

  return (
    <div
      ref={model.editorRef}
      aria-label="块状 Markdown 编辑器"
      className={cx(
        'block-editor',
        readOnly && 'block-editor--readonly',
        blockDrag.dragging && 'block-editor--block-dragging',
        className,
      )}
      onBlur={(event) => {
        const editor = event.currentTarget
        requestAnimationFrame(() => {
          model.handleEditorFocusChange(
            editor.contains(document.activeElement),
          )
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
      }}
      onClick={(event) => {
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
      }}
      onClickCapture={(event) => {
        if (blockDrag.consumeClickSuppression()) {
          event.preventDefault()
          event.stopPropagation()
          return
        }
        selectionDrag.onClickCapture(event)
      }}
      onFocus={() => {
        model.handleEditorFocusChange(true)
      }}
      onFocusCapture={(event) => {
        model.breakHistoryGroup()
        const target = event.target as HTMLElement
        const block = target.closest<HTMLElement>('[data-block-id]')
        if (block?.dataset.blockId) {
          model.lastFocusedBlockIdRef.current = block.dataset.blockId
        }
      }}
      onContextMenu={(event: ReactMouseEvent<HTMLDivElement>) =>
        interactions.openTextToolbarOnContextMenu(event)
      }
      onKeyDown={(event) => {
        if (isComposingKeyboardEvent(event.nativeEvent)) return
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
        interactions.editorKeyDown(event)
      }}
      onMouseDown={(event) => {
        model.breakHistoryGroup()
        const target = event.target as HTMLElement
        if (
          model.moveState &&
          !target.closest(
            '.block-editor__drop-target, .block-editor__selection-toolbar',
          )
        ) {
          model.cancelMove()
        }
        if (
          model.selectedBlockIds.length &&
          target.closest('[data-editor-input]') &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey
        ) {
          model.clearBlockSelection()
        }
        interactions.openTextToolbarOnRightMouseDown(event)
      }}
      onPointerCancel={(event) => {
        blockDrag.onPointerCancel(event)
        selectionDrag.onPointerCancel()
      }}
      onPointerDown={(event) => {
        model.breakHistoryGroup()
        if (blockDrag.onPointerDown(event)) return
        if (selectionDrag.onPointerDown(event)) model.clearBlockSelection()
      }}
      onPointerMove={(event) => {
        blockDrag.onPointerMove(event)
        applyDraggedSelection(selectionDrag.onPointerMove(event))
      }}
      onPointerUp={(event) => {
        blockDrag.onPointerUp(event)
        applyDraggedSelection(selectionDrag.onPointerUp(event))
      }}
      onPaste={interactions.pasteBlocks}
    >
      {selectionDrag.selectionRect ? (
        <div
          aria-hidden="true"
          className="block-editor__selection-rect"
          style={selectionDrag.selectionRect}
        />
      ) : null}
      {!readOnly ? (
        <EditorUtilityBar
          disabled={disabled}
          imageUpload={imageUpload}
          interactions={interactions}
          model={model}
        />
      ) : null}
      <div className="block-editor__document">
        {model.blocks.map((block, index) => (
          <EditorBlockRow
            key={block.id}
            block={block}
            blockDragState={blockDrag.state}
            disabled={disabled}
            imageUpload={imageUpload}
            index={index}
            interactions={interactions}
            model={model}
            placeholder={
              model.blocks[0]?.id === block.id ||
              model.tailDraftId === block.id
                ? placeholder
                : undefined
            }
            readOnly={readOnly}
            selectedImageBlockId={selectedImage.selection?.blockId}
            onClearSelectedImage={selectedImage.clear}
            onSelectImage={selectedImage.select}
          />
        ))}
      </div>
      {!readOnly ? (
        <EditorFloatingLayers
          disabled={disabled}
          imageUpload={imageUpload}
          interactions={interactions}
          model={model}
          selectedImage={selectedImage}
        />
      ) : null}
    </div>
  )
}
