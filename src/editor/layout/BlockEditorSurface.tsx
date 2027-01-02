import { isHostContent } from '../hostContent'
import { useRef, type ClipboardEvent } from 'react'
import { ActiveMatch } from '../search/ActiveMatch'
import { useSearch } from '../search/useSearch'
import { text } from '@/text'
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from 'react'

import { useEnterMotion } from '@/motion'
import { Button, Modal } from '@/ui'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { EditorImageUpload } from '../interactions/useEditorImageUpload'
import { useImageFileDrop } from '../interactions/useImageFileDrop'
import { useSelectedEditorImage } from '../blocks/image/useSelectedEditorImage'
import type { EditorShortcutInfo } from '../api/types'
import type { DocumentEditorProps } from '../types'
import { EditorBlockRow } from './EditorBlockRow'
import { EditorFloatingLayers } from './EditorFloatingLayers'
import { ImageOperationOverlay } from './ImageOperationOverlay'
import {
  CaretDecorationLayer,
  type CaretDecorationController,
} from './CaretDecorationLayer'
import { useEditorSurfaceEffects } from './useEditorSurfaceEffects'
import { useEditorSurfaceHandlers } from './useEditorSurfaceHandlers'
import { EditorUtilityBar } from '../toolbars/EditorUtilityBar'
import { SlashMenu } from '../toolbars/SlashMenu'
import { useSlashMenuAria } from '../toolbars/useSlashMenuAria'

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
  | 'enableSearch'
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

export const BlockEditorSurface = ({
  readOnly = false,
  hostReadOnly = readOnly,
  readingMode = false,
  showModeToggle = false,
  onToggleMode,
  showShortcutMenu = true,
  enableSearch = false,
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
  const search = useSearch(model, interactions.keymap, enableSearch && !disabled, readOnly)
  const plainPaste = useRef<EventTarget | null>(null)
  const openSearch = search.open
  const copySelected = (event: ClipboardEvent<HTMLDivElement>) => {
    if (readOnly || disabled || !model.selectedBlockIds.length || event.defaultPrevented) return
    if (!(event.target as HTMLElement).closest('[data-editor-input]')) return
    event.preventDefault()
    if (event.type === 'cut') void interactions.cutSelectedBlocks()
    else void interactions.copySelectedBlocks()
  }
  const selectedImage = useSelectedEditorImage(
    model.blocks,
    disabled || readOnly,
  )
  useSlashMenuAria(model)
  const slashMenu = model.slashMenu
  const slashMenuBlock = slashMenu
    ? model.blocks.find((block) => block.id === slashMenu.blockId)
    : undefined
  const { dismissContextMenu } = interactions
  const imageDrop = useImageFileDrop({
    model,
    imageUpload,
    enabled: !readOnly && !disabled && imageUpload.supportsDragDrop,
  })
  const dropLineRef = useEnterMotion<HTMLDivElement>('indicator', {
    active: Boolean(imageDrop.indicator),
  })
  const {
    viewerBlock,
    setViewerBlockId,
    canOpenViewer,
    viewerState,
    viewerModule,
  } = useEditorSurfaceEffects({
    model,
    selectedImage,
    dismissContextMenu,
    minHeight,
    readOnly,
    disabled,
    readingMode,
    showShortcutMenu,
    retainImageUrl,
  })
  const { blockDrag, selectionDrag, handlers } = useEditorSurfaceHandlers({
    model,
    interactions,
    selectedImage,
    readOnly,
    disabled,
  })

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
      {...handlers}
      tabIndex={enableSearch && readOnly && !disabled ? 0 : undefined}
      onKeyDownCapture={(event) => {
        plainPaste.current = null
        if (isHostContent(event.target) || (event.target as Element).closest('.block-editor__extension')) return
        if ((event.target as Element).closest('.block-editor__search')) {
          search.onKeyDown(event)
          return
        }
        onKeyDownCapture(event)
        search.onKeyDown(event)
        if (event.defaultPrevented || disabled || readOnly || event.nativeEvent.isComposing) return
        if ((event.target as Element).closest('[data-editor-input]') && interactions.keymap.matches('editor:paste-plain', event)) {
          if (interactions.keymap.usesDefaultKeys('editor:paste-plain')) {
            plainPaste.current = event.target
          } else {
            event.preventDefault()
            interactions.pastePlainAtCaret(event.target as HTMLElement)
          }
        }
      }}
      onKeyUpCapture={() => { plainPaste.current = null }}
      onBlurCapture={() => { plainPaste.current = null }}
      onInputCapture={(event) => { if (!isHostContent(event.target)) interactions.handleInputCapture(event) }}
      onCompositionStartCapture={(event) => { if (!isHostContent(event.target)) interactions.handleCompositionStartCapture() }}
      onCompositionEndCapture={(event) => { if (!isHostContent(event.target)) interactions.handleCompositionEndCapture() }}
      onCopy={copySelected}
      onCut={copySelected}
      onPaste={(event) => {
        if (isHostContent(event.target)) return
        const plain = plainPaste.current === event.target
        plainPaste.current = null
        interactions.pasteBlocks(event, plain)
      }}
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
      {enableSearch || (!hostReadOnly && (!readingMode || showModeToggle)) ? (
        <EditorUtilityBar
          disabled={disabled}
          interactions={interactions}
          model={model}
          onToggleMode={onToggleMode}
          readingMode={readOnly}
          onFind={openSearch && (() => openSearch())}
          showModeToggle={showModeToggle}
          showShortcutMenu={showShortcutMenu}
          validateFile={validateFile}
        />
      ) : null}
      {search.content}
      <ActiveMatch.Provider value={search.active}>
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
      </ActiveMatch.Provider>
      <CaretDecorationLayer
        ref={caretDecorationRef}
        onAutoHide={onCaretDecorationAutoHide}
      />
      {slashMenu && slashMenuBlock && !readOnly && !disabled ? (
        <SlashMenu
          hostItems={interactions.hostSlashItems}
          activeIndex={slashMenu.activeIndex}
          anchorRect={slashMenu.anchorRect}
          block={slashMenuBlock}
          editorRef={model.editorRef}
          itemId={slashMenu.itemId}
          menuId={model.slashMenuId}
          onActivate={interactions.activateSlashMenuItem}
          onSelect={interactions.selectSlashMenuItem}
        />
      ) : null}
      {!readOnly ? (
        <EditorFloatingLayers
          disabled={disabled}
          imageUpload={imageUpload}
          interactions={interactions}
          model={model}
          selectedImage={selectedImage}
          shortcutCatalog={shortcutCatalog}
          onFind={openSearch && ((value) => openSearch(false, value))}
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
