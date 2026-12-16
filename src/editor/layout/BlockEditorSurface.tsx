import { type MouseEvent as ReactMouseEvent, useEffect, useState } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { useEnterMotion } from '@/motion'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import { useBlockDragReorder } from '../selection/useBlockDragReorder'
import { useBlockSelectionDrag } from '../selection/useBlockSelectionDrag'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { EditorImageUpload } from '../interactions/useEditorImageUpload'
import { useImageFileDrop } from '../interactions/useImageFileDrop'
import { useSelectedEditorImage } from '../blocks/image/useSelectedEditorImage'
import { ImageViewer } from '../blocks/image/ImageViewer'
import type { ImageBlock } from '@/model/types'
import type { DocumentEditorProps } from '../types'
import { EditorBlockRow } from './EditorBlockRow'
import { EditorFloatingLayers } from './EditorFloatingLayers'
import { ImageOperationOverlay } from './ImageOperationOverlay'
import { EditorUtilityBar } from '../toolbars/EditorUtilityBar'

const cx = (...classes: Array<string | false | undefined>) =>
  classes.filter(Boolean).join(' ')

type BlockEditorSurfaceProps = Pick<
  DocumentEditorProps,
  'readOnly' | 'disabled' | 'placeholder' | 'className' | 'validateFile'
> & {
  model: BlockEditorModel
  interactions: BlockEditorInteractions
  imageUpload: EditorImageUpload
  retainImageUrl?: (previewUrl: string) => () => void
}

export const BlockEditorSurface = ({
  readOnly = false,
  disabled = false,
  placeholder = '输入正文',
  className,
  validateFile,
  model,
  interactions,
  imageUpload,
  retainImageUrl,
}: BlockEditorSurfaceProps) => {
  const selectedImage = useSelectedEditorImage(
    model.blocks,
    disabled || readOnly,
  )
  const [viewerBlockId, setViewerBlockId] = useState<string | null>(null)
  const viewerBlock = viewerBlockId
    ? model.blocks.find(
        (block): block is ImageBlock =>
          block.id === viewerBlockId && block.type === 'image',
      )
    : undefined
  const selectionDrag = useBlockSelectionDrag(!readOnly && !disabled)
  const {
    clearBlockSelection,
    closeInsertMenu,
    discardTailDraft,
    setShortcutDrawerOpen,
    setToolbarBlockId,
  } = model
  const { dismissTextToolbar } = interactions
  const imageDrop = useImageFileDrop({
    model,
    imageUpload,
    enabled: !readOnly && !disabled && imageUpload.supportsDragDrop,
  })
  const dropLineRef = useEnterMotion<HTMLDivElement>('indicator', {
    active: Boolean(imageDrop.indicator),
  })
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
    if (!viewerBlock || disabled || readOnly) {
      if (viewerBlockId) setViewerBlockId(null)
      return
    }
  }, [disabled, readOnly, viewerBlock, viewerBlockId])

  useEffect(() => {
    if (!viewerBlock?.url || !retainImageUrl || disabled || readOnly) return
    return retainImageUrl(viewerBlock.url)
  }, [disabled, readOnly, retainImageUrl, viewerBlock?.url])

  useEffect(() => {
    if (!disabled) return
    clearBlockSelection()
    discardTailDraft()
    setToolbarBlockId(null)
    closeInsertMenu(false)
    setShortcutDrawerOpen(false)
    dismissTextToolbar()
    setViewerBlockId(null)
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
      {...imageDrop.dropHandlers}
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
        const target = event.target as HTMLElement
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
        if (
          !(event.target as HTMLElement).closest(
            '.block-editor__image-toolbar',
          )
        ) {
          model.breakHistoryGroup()
        }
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
      {imageDrop.indicator ? (
        <div
          ref={dropLineRef}
          aria-hidden="true"
          className="block-editor__file-drop-line"
          data-file-drop-boundary={imageDrop.indicator.boundary}
          style={{
            top: imageDrop.indicator.top,
            left: imageDrop.indicator.left,
            width: imageDrop.indicator.width,
          }}
        />
      ) : null}
      {imageUpload.feedback ? (
        <ImageOperationOverlay
          editorRef={model.editorRef}
          feedback={imageUpload.feedback}
        />
      ) : null}
      {!readOnly ? (
        <EditorUtilityBar
          disabled={disabled}
          imageUpload={imageUpload}
          interactions={interactions}
          model={model}
          validateFile={validateFile}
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
            onViewImage={(blockId) => {
              if (!disabled && !readOnly) setViewerBlockId(blockId)
            }}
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
          onViewImage={(blockId) => {
            if (!disabled) setViewerBlockId(blockId)
          }}
        />
      ) : null}
      {viewerBlock && !disabled && !readOnly ? (
        <ImageViewer
          alt={viewerBlock.alt}
          url={viewerBlock.url}
          onClose={() => setViewerBlockId(null)}
        />
      ) : null}
    </div>
  )
}
