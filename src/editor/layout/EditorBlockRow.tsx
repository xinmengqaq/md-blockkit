import { createBlockId } from '@/model/ids'
import { insertBlockBefore, insertBlockAfter } from '@/model/commands'
import { ExtensionContent } from './ExtensionContent'
import { Plus } from 'lucide-react'
import { sameChoice } from '../actions/definitions'
import { useRef } from 'react'

import { useEnterMotion } from '@/motion'
import type { EditorBlock, InsertionTarget } from '@/model/types'
import { text } from '../text'
import { convertActionId, insertActionId } from '../actions/ids'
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
  readingMode?: boolean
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
  readingMode = false,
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
    if (insertMenu?.blockId === block.id && insertMenu.position === position) {
      model.closeInsertMenu(false)
      return
    }
    const origin =
      pendingInsertOriginRef.current ?? model.captureFocusPosition()
    pendingInsertOriginRef.current = null
    model.setToolbarBlockId(null)
    model.closeSlashMenu()
    interactions.dismissContextMenu()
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

  const native = (
    <EditorBlockContent
      block={block}
      info={model.renderBlock ? interactions.editor.getDocumentSnapshot().blocks[index] : undefined}
      renderBlock={model.renderBlock}
      disabled={disabled}
      imageUpload={imageUpload}
      interactions={interactions}
      model={model}
      placeholder={placeholder}
      readOnly={readOnly}
      readingMode={readingMode}
      selectedImageBlockId={selectedImageBlockId}
      onSelectImage={(blockId, anchor) => {
        model.clearBlockSelection()
        model.closeInsertMenu(false)
        model.closeSlashMenu()
        model.setToolbarBlockId(null)
        interactions.dismissContextMenu()
        onSelectImage(blockId, anchor)
      }}
      onViewImage={onViewImage}
    />
  )
  const content =
    block.type === 'extension' ? (
      <ExtensionContent
        block={block}
        model={model}
        readOnly={readOnly || disabled}
      />
    ) : (
      native
    )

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
              model.toolbarBlockId === block.id &&
              model.blocks.length === 1 &&
              isEmptyEditorBlock(block)
            }
            disableMoveDown={index === model.blocks.length - 1}
            disableMoveUp={index === 0}
            open={model.toolbarBlockId === block.id}
            selected={model.selectedBlockIds.includes(block.id)}
            onClose={() => model.setToolbarBlockId(null)}
            onConvert={(choice) => {
              const targetChoice = sameChoice(block, choice)
                ? ({ type: 'paragraph' } as const)
                : choice
              void interactions.dispatchAction(convertActionId(targetChoice), {
                scope: 'block',
                blockId: block.id,
              })
            }}
            onDelete={deleteBlock}
            onDuplicate={() => {
              void interactions.dispatchAction('block:duplicate', {
                scope: 'block',
                blockId: block.id,
              })
            }}
            onInsert={(type) => {
              void interactions.dispatchAction(insertActionId({ type }), {
                scope: 'block',
                blockId: block.id,
                insertionTarget: { blockId: block.id, position: 'after' },
              })
            }}
            onMove={(direction) => {
              void interactions.dispatchAction(
                direction === 'up' ? 'block:move-up' : 'block:move-down',
                { scope: 'block', blockId: block.id },
              )
            }}
            onToggle={(modifiers) => {
              if (
                modifiers.ctrlKey ||
                modifiers.metaKey ||
                modifiers.shiftKey
              ) {
                model.setToolbarBlockId(null)
                model.closeInsertMenu(false)
                model.closeSlashMenu()
                onClearSelectedImage()
                interactions.dismissContextMenu()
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
              model.closeSlashMenu()
              interactions.dismissContextMenu()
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
      <div className="block-editor__block-content">{content}</div>

      {index === model.blocks.length - 1
        ? renderDragTarget(index + 1, true)
        : null}
      {index === model.blocks.length - 1
        ? renderMoveTarget(index + 1, true)
        : null}
      {!readOnly && insertMenu?.blockId === block.id ? (
        <BlockInsertMenu
          disabled={disabled}
          placement={insertMenu.position}
          hostItems={interactions.hostActions('insert', [block.id], insertMenu.position)}
          extensions={model.extensions}
          onInsertExtension={(definition) => {
            if (disabled) return
            const extension = {
              id: createBlockId(),
              type: 'extension' as const,
              name: definition.name,
              data: definition.create?.() ?? '',
            }
            const insert =
              insertMenu.position === 'before'
                ? insertBlockBefore
                : insertBlockAfter
            const current = model.blocksRef.current
            const next = insert(current, block.id, extension)
            if (next === current) return
            model.clearBlockSelection()
            model.commit(next)
            model.closeInsertMenu()
            model.focusBlock(extension.id)
          }}
          onClose={closeInsertMenuFromMenu}
          onSelect={(choice) => {
            void interactions.dispatchAction(insertActionId(choice), {
              scope: 'block',
              blockId: block.id,
              insertionTarget: insertMenu,
              fromInsertMenu: true,
            })
          }}
        />
      ) : null}
    </div>
  )
}
