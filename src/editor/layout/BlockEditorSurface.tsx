import { text } from '@/text'
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { useEnterMotion } from '@/motion'
import { useEditorFeatureState } from '@/lazy/useEditorFeature'
import { Button, Modal } from '@/ui'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import { useBlockDragReorder } from '../selection/useBlockDragReorder'
import { useBlockSelectionDrag } from '../selection/useBlockSelectionDrag'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { EditorImageUpload } from '../interactions/useEditorImageUpload'
import { useImageFileDrop } from '../interactions/useImageFileDrop'
import { useSelectedEditorImage } from '../blocks/image/useSelectedEditorImage'
import type { EditorBlock, ImageBlock } from '@/model/types'
import type { EditorShortcutInfo } from '../api/types'
import type { DocumentEditorProps } from '../types'
import { EditorBlockRow } from './EditorBlockRow'
import { EditorFloatingLayers } from './EditorFloatingLayers'
import { ImageOperationOverlay } from './ImageOperationOverlay'
import {
  CaretDecorationLayer,
  type CaretDecorationController,
} from './CaretDecorationLayer'
import { countMinHeightFillParagraphs } from './minHeightFill'
import { EditorUtilityBar } from '../toolbars/EditorUtilityBar'

const cx = (...classes: Array<string | false | undefined>) =>
  classes.filter(Boolean).join(' ')

type BlockEditorSurfaceProps = Pick<
  DocumentEditorProps,
  | 'readOnly'
  | 'disabled'
  | 'placeholder'
  | 'minHeight'
  | 'tableWidth'
  | 'tableMaxHeight'
  | 'className'
  | 'validateFile'
  | 'showShortcutMenu'
> & {
  hostReadOnly?: boolean
  readingMode?: boolean
  showModeToggle?: boolean
  onToggleMode?: () => void
  shortcutCatalog: readonly EditorShortcutInfo[]
  onKeyDownCapture: (event: ReactKeyboardEvent<HTMLDivElement>) => void
  model: BlockEditorModel
  interactions: BlockEditorInteractions
  imageUpload: EditorImageUpload
  retainImageUrl?: (previewUrl: string) => () => void
  caretDecorationRef: RefObject<CaretDecorationController | null>
  onCaretDecorationAutoHide: (reason: 'invalid' | 'no-space') => void
}

const findImageViewerBlock = (
  blocks: EditorBlock[],
  blockId: string,
): ImageBlock | undefined => {
  for (const block of blocks) {
    if (block.id === blockId) {
      return block.type === 'image' ? block : undefined
    }
    if (block.type === 'details') {
      const nested = findImageViewerBlock(block.blocks, blockId)
      if (nested) return nested
    }
  }
  return undefined
}

export const BlockEditorSurface = ({
  readOnly = false,
  hostReadOnly = readOnly,
  readingMode = false,
  showModeToggle = false,
  onToggleMode,
  showShortcutMenu = true,
  shortcutCatalog,
  onKeyDownCapture,
  disabled = false,
  placeholder = '输入正文',
  minHeight,
  tableWidth,
  tableMaxHeight,
  className,
  validateFile,
  model,
  interactions,
  imageUpload,
  retainImageUrl,
  caretDecorationRef,
  onCaretDecorationAutoHide,
}: BlockEditorSurfaceProps) => {
  const selectedImage = useSelectedEditorImage(
    model.blocks,
    disabled || readOnly,
  )
  const [viewerBlockId, setViewerBlockId] = useState<string | null>(null)
  const viewerBlock = viewerBlockId
    ? findImageViewerBlock(model.blocks, viewerBlockId)
    : undefined
  const canOpenViewer = !disabled && (!readOnly || readingMode)
  const viewerState = useEditorFeatureState(
    'image-viewer',
    Boolean(viewerBlock && canOpenViewer),
  )
  const viewerModule = viewerState.module
  const fillKey =
    minHeight === undefined
      ? null
      : `${model.documentRevision}:${minHeight}`
  const filledKeyRef = useRef<string | null>(null)
  const previousReadingModeRef = useRef(readingMode)
  const selectionDrag = useBlockSelectionDrag(!readOnly && !disabled)
  const {
    clearBlockSelection,
    closeInsertMenu,
    discardTailDraft,
    setShortcutDrawerOpen,
    setToolbarBlockId,
  } = model
  const { dismissContextMenu } = interactions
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
      dismissContextMenu()
      model.setShortcutDrawerOpen(false)
    },
  })

  useLayoutEffect(() => {
    if (minHeight === undefined || readOnly || disabled) return
    if (fillKey === null || filledKeyRef.current === fillKey) return
    const editor = model.editorRef.current
    if (!editor) return
    const fill = () => {
      if (filledKeyRef.current === fillKey) return true
      const count = countMinHeightFillParagraphs(editor, minHeight)
      if (count === null) return false
      filledKeyRef.current = fillKey
      if (count > 0) model.appendFillParagraphs(count)
      return true
    }
    if (fill() || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (fill()) observer.disconnect()
    })
    observer.observe(editor.querySelector('.block-editor__document') ?? editor)
    return () => observer.disconnect()
  }, [
    disabled,
    fillKey,
    minHeight,
    model,
    readOnly,
  ])

  useEffect(() => {
    if (!viewerBlock || !canOpenViewer) {
      if (viewerBlockId) setViewerBlockId(null)
      return
    }
  }, [canOpenViewer, viewerBlock, viewerBlockId])

  useEffect(() => {
    if (!viewerBlock?.url || !retainImageUrl || !canOpenViewer) return
    return retainImageUrl(viewerBlock.url)
  }, [canOpenViewer, retainImageUrl, viewerBlock?.url])

  // 切换阅读/编辑模式只清理临时选区与浮层，不改正文和历史。
  useEffect(() => {
    if (showShortcutMenu) return
    setShortcutDrawerOpen(false)
  }, [setShortcutDrawerOpen, showShortcutMenu])

  useEffect(() => {
    if (previousReadingModeRef.current === readingMode) return
    previousReadingModeRef.current = readingMode
    clearBlockSelection()
    closeInsertMenu(false)
    model.cancelMove()
    setShortcutDrawerOpen(false)
    dismissContextMenu()
    selectedImage.clear()
    setViewerBlockId(null)
    if (readingMode) {
      model.discardTailDraft()
      window.getSelection()?.removeAllRanges()
    }
  }, [
    clearBlockSelection,
    closeInsertMenu,
    dismissContextMenu,
    model,
    readingMode,
    selectedImage,
    setShortcutDrawerOpen,
  ])

  useEffect(() => {
    if (!disabled) return
    clearBlockSelection()
    discardTailDraft()
    setToolbarBlockId(null)
    closeInsertMenu(false)
    setShortcutDrawerOpen(false)
    dismissContextMenu()
    setViewerBlockId(null)
  }, [
    clearBlockSelection,
    disabled,
    dismissContextMenu,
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
    dismissContextMenu()
    model.selectBlocks(blockIds, blockIds.at(-1) ?? null)
  }

  const tableWidthValue =
    typeof tableWidth === 'number'
      ? Number.isFinite(tableWidth) && tableWidth > 0
        ? `${tableWidth}px`
        : undefined
      : typeof tableWidth === 'string' && tableWidth.trim()
        ? tableWidth.trim()
        : undefined
  const tableMaxHeightValue =
    typeof tableMaxHeight === 'number' &&
    Number.isFinite(tableMaxHeight) &&
    tableMaxHeight > 0
      ? `${tableMaxHeight}px`
      : undefined
  const rootStyle =
    tableWidthValue === undefined && tableMaxHeightValue === undefined
      ? undefined
      : ({
          ...(tableWidthValue === undefined
            ? {}
            : { '--mbk-table-width': tableWidthValue }),
          ...(tableMaxHeightValue === undefined
            ? {}
            : { '--mbk-table-max-height': tableMaxHeightValue }),
        } as CSSProperties)

  return (
    <div
      ref={model.editorRef}
      aria-label={text.editorLabel}
      className={cx(
        'block-editor',
        hostReadOnly && 'block-editor--readonly',
        readingMode && 'block-editor--reading',
        blockDrag.dragging && 'block-editor--block-dragging',
        className,
      )}
      style={rootStyle}
      {...imageDrop.dropHandlers}
      onBlur={(event) => {
        const editor = event.currentTarget
        requestAnimationFrame(() => {
          model.handleEditorFocusChange(
            editor.contains(document.activeElement),
          )
          if (interactions.isContextMenuOpen()) return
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
        interactions.handleContextMenu(event)
      }
      onKeyDownCapture={onKeyDownCapture}
      onKeyDown={(event) => {
        if (event.defaultPrevented) return
        if (isComposingKeyboardEvent(event.nativeEvent)) return
        if (event.key === 'Escape' && interactions.isContextMenuOpen()) {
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
          event.button === 0 &&
          model.selectedBlockIds.length &&
          target.closest('[data-editor-input]') &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey
        ) {
          model.clearBlockSelection()
        }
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
      {!hostReadOnly && (!readingMode || showModeToggle) ? (
        <EditorUtilityBar
          disabled={disabled}
          interactions={interactions}
          model={model}
          onToggleMode={onToggleMode}
          readingMode={readingMode}
          showModeToggle={showModeToggle}
          showShortcutMenu={showShortcutMenu}
          validateFile={validateFile}
        />
      ) : null}
      <div
        className="block-editor__document"
        style={minHeight === undefined ? undefined : { minHeight }}
      >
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
              readingMode
                ? undefined
                : model.blocks[0]?.id === block.id ||
                    model.tailDraftId === block.id
                  ? placeholder
                  : undefined
            }
            readOnly={readOnly}
            readingMode={readingMode}
            selectedImageBlockId={selectedImage.selection?.blockId}
            onClearSelectedImage={selectedImage.clear}
            onSelectImage={selectedImage.select}
            onViewImage={(blockId) => {
              if (canOpenViewer) setViewerBlockId(blockId)
            }}
          />
        ))}
      </div>
      <CaretDecorationLayer
        ref={caretDecorationRef}
        onAutoHide={onCaretDecorationAutoHide}
      />
      {!readOnly ? (
        <EditorFloatingLayers
          disabled={disabled}
          imageUpload={imageUpload}
          interactions={interactions}
          model={model}
          selectedImage={selectedImage}
          shortcutCatalog={shortcutCatalog}
          showShortcutMenu={showShortcutMenu}
          onViewImage={(blockId) => {
            if (canOpenViewer) setViewerBlockId(blockId)
          }}
        />
      ) : null}
      {viewerBlock && canOpenViewer && viewerModule ? (
        <viewerModule.ImageViewer
          alt={viewerBlock.alt}
          url={viewerBlock.url}
          onClose={() => setViewerBlockId(null)}
        />
      ) : null}
      {viewerBlock && canOpenViewer && viewerState.status === 'error' ? (
        <Modal
          open
          title={text.image.viewerLabel}
          onClose={() => setViewerBlockId(null)}
          footer={
            <>
              <Button
                onClick={() => setViewerBlockId(null)}
                variant="secondary"
              >
                {text.image.viewerClose}
              </Button>
              <Button onClick={viewerState.retry}>{text.lazyBlock.retry}</Button>
            </>
          }
        >
          <p role="alert">{text.image.viewerLoadFailed}</p>
        </Modal>
      ) : null}
    </div>
  )
}
