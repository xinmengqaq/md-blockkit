import { Plus } from 'lucide-react'
import { useRef } from 'react'

import { useEnterMotion } from '@/motion'
import type { EditorBlock, InsertionTarget } from '@/model/types'
import { text } from '../text'
import { BlockInsertMenu } from '../toolbars/BlockInsertMenu'
import { BlockToolbar } from '../toolbars/BlockToolbar'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import {
  isEmptyEditorBlock,
  type BlockEditorModel,
} from '../useBlockEditorModel'
import type { EditorImageUpload } from '../interactions/useEditorImageUpload'
import type { BlockFocusSnapshot } from '../selection/useBlockFocus'
import type { BlockDragState } from '../selection/useBlockDragReorder'
import { EditorBlockContent } from './EditorBlockContent'

type EditorBlockRowProps = {
  block: EditorBlock
  blockDragState?: BlockDragState | null
  disabled: boolean
  imageUpload: EditorImageUpload
  index: number
  interactions: BlockEditorInteractions
  model: BlockEditorModel
  placeholder?: string
  readOnly: boolean
  selectedImageBlockId?: string
  onClearSelectedImage: () => void
  onSelectImage: (blockId: string, anchor: HTMLElement) => void
  onViewImage: (blockId: string) => void
}

const DragDropIndicator = ({
  boundary,
  end,
}: {
  boundary: number
  end: boolean
}) => {
  const indicatorRef = useEnterMotion<HTMLDivElement>('indicator')
  return (
    <div
      ref={indicatorRef}
      aria-hidden="true"
      className={`block-editor__drop-target block-editor__drop-target--drag${end ? ' block-editor__drop-target--end' : ''} is-active`}
      data-drop-boundary={boundary}
    />
  )
}

export const EditorBlockRow = ({
  block,
  blockDragState,
  disabled,
  imageUpload,
  index,
  interactions,
  model,
  placeholder,
  readOnly,
  selectedImageBlockId,
  onClearSelectedImage,
  onSelectImage,
  onViewImage,
}: EditorBlockRowProps) => {
  const pendingInsertOriginRef = useRef<BlockFocusSnapshot | null>(null)
  const beforeButtonRef = useRef<HTMLButtonElement | null>(null)
  const afterButtonRef = useRef<HTMLButtonElement | null>(null)
  const insertMenu = model.insertMenu
  const moveState = model.moveState
  const isInsertBeforeOpen =
    insertMenu?.blockId === block.id && insertMenu.position === 'before'
  const isInsertAfterOpen =
    insertMenu?.blockId === block.id && insertMenu.position === 'after'
  const isDragging = blockDragState?.blockIds.includes(block.id) ?? false

  const captureInsertOrigin = () => {
    if (!model.insertMenu) {
      pendingInsertOriginRef.current = model.captureFocusPosition()
    }
  }

  const closeInsertMenuFromMenu = () => {
    const restored = model.closeInsertMenu(true)
    if (restored) return
    const trigger =
      insertMenu?.position === 'before'
        ? beforeButtonRef.current
        : afterButtonRef.current
    trigger?.focus()
  }

  const toggleInsertMenu = (position: InsertionTarget['position']) => {
    if (
      insertMenu?.blockId === block.id &&
      insertMenu.position === position
    ) {
      model.closeInsertMenu(false)
      return
    }
    const origin =
      pendingInsertOriginRef.current ?? model.captureFocusPosition()
    pendingInsertOriginRef.current = null
    model.setToolbarBlockId(null)
    interactions.dismissTextToolbar()
    model.setShortcutDrawerOpen(false)
    model.openInsertMenu({ blockId: block.id, position }, origin)
  }

  const renderDragTarget = (boundary: number, end = false) => {
    if (!blockDragState || blockDragState.targetBoundary !== boundary) {
      return null
    }
    return <DragDropIndicator boundary={boundary} end={end} />
  }

  const renderMoveTarget = (boundary: number, end = false) => {
    if (readOnly || !moveState) return null
    if (!moveState.boundaries.includes(boundary)) return null
    const active = moveState.targetBoundary === boundary
    const label =
      boundary >= model.blocks.length
        ? text.selection.moveEnd
        : text.selection.moveBefore(boundary + 1)
    return (
      <button
        aria-current={active ? 'true' : undefined}
        aria-label={label}
        className={`block-editor__drop-target${active ? ' is-active' : ''}${end ? ' block-editor__drop-target--end' : ''}`}
        data-drop-boundary={boundary}
        title={label}
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          model.moveSelectedBlocksToBoundary(boundary)
        }}
        onFocus={() => model.setMoveTarget(boundary)}
        onMouseEnter={() => model.setMoveTarget(boundary)}
      />
    )
  }

  const deleteBlock = () => {
    if (block.type === 'image') {
      imageUpload.setRemoveBlock(block)
      return
    }
    model.deleteToolbarBlock(block.id)
  }

  return (
    <div
      className={`block-editor__block${model.selectedBlockIds.includes(block.id) ? ' is-multi-selected' : ''}${isDragging ? ' is-dragging' : ''}`}
      data-selected={model.selectedBlockIds.includes(block.id) || undefined}
      data-block-id={block.id}
    >
      {!readOnly ? (
        <>
          {renderDragTarget(index)}
          {renderMoveTarget(index)}
          <BlockToolbar
            block={block}
            disabled={disabled}
            disableDelete={
              model.blocks.length === 1 && isEmptyEditorBlock(block)
            }
            disableMoveDown={index === model.blocks.length - 1}
            disableMoveUp={index === 0}
            open={model.toolbarBlockId === block.id}
            selected={model.selectedBlockIds.includes(block.id)}
            onClose={() => model.setToolbarBlockId(null)}
            onConvert={(choice) => {
              if (choice.type === 'image') {
                model.setToolbarBlockId(null)
                imageUpload.openInsert({ blockId: block.id, position: 'after' })
                return
              }
              model.convertBlock(
                block.id,
                block.type === choice.type ? { type: 'paragraph' } : choice,
              )
            }}
            onDelete={deleteBlock}
            onDuplicate={() => model.duplicateBlocks([block.id])}
            onInsert={(type) => {
              if (type === 'image') {
                model.setToolbarBlockId(null)
                imageUpload.openInsert({ blockId: block.id, position: 'after' })
                return
              }
              model.insertToolbarBlock(block.id, type)
            }}
            onMove={(direction) => model.moveToolbarBlock(block.id, direction)}
            onToggle={(modifiers) => {
              if (
                modifiers.ctrlKey ||
                modifiers.metaKey ||
                modifiers.shiftKey
              ) {
                model.setToolbarBlockId(null)
                model.closeInsertMenu(false)
                onClearSelectedImage()
                interactions.dismissTextToolbar()
                model.setShortcutDrawerOpen(false)
                model.selectBlock(
                  block.id,
                  modifiers.shiftKey ? 'range' : 'toggle',
                )
                return
              }
              model.clearBlockSelection()
              onClearSelectedImage()
              model.closeInsertMenu(false)
              interactions.dismissTextToolbar()
              model.setShortcutDrawerOpen(false)
              model.setToolbarBlockId((current) =>
                current === block.id ? null : block.id,
              )
            }}
          />
          {index === 0 ? (
            <button
              ref={beforeButtonRef}
              aria-expanded={isInsertBeforeOpen}
              aria-label={text.insert.before}
              className="block-editor__insert-button block-editor__insert-button--before"
              disabled={disabled}
              title={text.insert.beforeTitle}
              type="button"
              onClick={() => toggleInsertMenu('before')}
              onMouseDown={captureInsertOrigin}
            >
              <Plus aria-hidden="true" />
            </button>
          ) : null}
          <button
            ref={afterButtonRef}
            aria-expanded={isInsertAfterOpen}
            aria-label={text.insert.after}
            className="block-editor__insert-button"
            disabled={disabled}
            title={text.insert.afterTitle}
            type="button"
            onClick={() => toggleInsertMenu('after')}
            onMouseDown={captureInsertOrigin}
          >
            <Plus aria-hidden="true" />
          </button>
        </>
      ) : null}
      <div className="block-editor__block-content">
        <EditorBlockContent
          block={block}
          disabled={disabled}
          imageUpload={imageUpload}
          interactions={interactions}
          model={model}
          placeholder={placeholder}
          readOnly={readOnly}
          selectedImageBlockId={selectedImageBlockId}
          onSelectImage={(blockId, anchor) => {
            model.clearBlockSelection()
            model.closeInsertMenu(false)
            model.setToolbarBlockId(null)
            interactions.dismissTextToolbar()
            onSelectImage(blockId, anchor)
          }}
          onViewImage={onViewImage}
        />
      </div>
      {index === model.blocks.length - 1
        ? renderDragTarget(index + 1, true)
        : null}
      {index === model.blocks.length - 1 ? renderMoveTarget(index + 1, true) : null}
      {!readOnly && insertMenu?.blockId === block.id ? (
        <BlockInsertMenu
          disabled={disabled}
          placement={insertMenu.position}
          onClose={closeInsertMenuFromMenu}
          onSelect={(choice) => {
            if (choice.type === 'image') {
              const origin = model.takeInsertOrigin()
              model.closeInsertMenu(false)
              imageUpload.openInsert(insertMenu, origin)
              return
            }
            model.insertBlock(choice)
          }}
        />
      ) : null}
    </div>
  )
}
