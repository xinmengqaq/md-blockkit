import { Plus } from 'lucide-react'
import { useRef } from 'react'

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
import { EditorBlockContent } from './EditorBlockContent'

type EditorBlockRowProps = {
  block: EditorBlock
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
}

export const EditorBlockRow = ({
  block,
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
}: EditorBlockRowProps) => {
  const pendingInsertOriginRef = useRef<BlockFocusSnapshot | null>(null)
  const insertMenu = model.insertMenu
  const isInsertBeforeOpen =
    insertMenu?.blockId === block.id && insertMenu.position === 'before'
  const isInsertAfterOpen =
    insertMenu?.blockId === block.id && insertMenu.position === 'after'

  const captureInsertOrigin = () => {
    if (!model.insertMenu) {
      pendingInsertOriginRef.current = model.captureFocusPosition()
    }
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

  const deleteBlock = () => {
    if (block.type === 'image') {
      imageUpload.setRemoveBlock(block)
      return
    }
    model.deleteToolbarBlock(block.id)
  }

  return (
    <div
      className={`block-editor__block${model.selectedBlockIds.includes(block.id) ? ' is-multi-selected' : ''}`}
      data-selected={model.selectedBlockIds.includes(block.id) || undefined}
      data-block-id={block.id}
    >
      {!readOnly ? (
        <>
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
            onDuplicate={() => model.duplicateToolbarBlock(block.id)}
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
          interactions={interactions}
          model={model}
          placeholder={placeholder}
          readOnly={readOnly}
          selectedImageBlockId={selectedImageBlockId}
          onSelectImage={(blockId, anchor) => {
            model.closeInsertMenu(false)
            model.setToolbarBlockId(null)
            interactions.dismissTextToolbar()
            onSelectImage(blockId, anchor)
          }}
        />
      </div>
      {!readOnly && insertMenu?.blockId === block.id ? (
        <BlockInsertMenu
          disabled={disabled}
          placement={insertMenu.position}
          onClose={() => model.closeInsertMenu(true)}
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
