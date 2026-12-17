import { useRef } from 'react'

import { createParagraphBlock } from '@/model/blockModel'
import {
  canConvertBlock,
  convertBlockChoice,
  exitListItem,
  removeBlock,
  updateBlock,
} from '@/model/commands'
import type { HistoryCommitOptions } from '@/model/history'
import type { DetailsBlock as DetailsBlockType, EditorBlock } from '@/model/types'
import { assertNever } from '@/model/assertNever'
import { DetailsBlock } from '../blocks/DetailsBlock'
import { CodeBlock } from '../blocks/CodeBlock'
import { HeadingBlock } from '../blocks/HeadingBlock'
import { ImageBlock } from '../blocks/image/ImageBlock'
import { ListBlock } from '../blocks/ListBlock'
import { ParagraphBlock } from '../blocks/ParagraphBlock'
import { QuoteBlock } from '../blocks/QuoteBlock'
import { TableBlock } from '../blocks/table/TableBlock'
import type { EditorImageUpload } from '../interactions/useEditorImageUpload'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import type { BlockEditorModel } from '../useBlockEditorModel'

type EditorBlockContentProps = {
  block: EditorBlock
  disabled: boolean
  embedded?: boolean
  imageUpload: EditorImageUpload
  interactions: BlockEditorInteractions
  model: BlockEditorModel
  placeholder?: string
  readOnly: boolean
  readingMode?: boolean
  selectedImageBlockId?: string
  onSelectImage: (blockId: string, anchor: HTMLElement) => void
  onViewImage: (blockId: string) => void
}

const focusInnerBlock = (
  model: BlockEditorModel,
  blockId: string,
): void => {
  requestAnimationFrame(() => {
    const editor = model.editorRef.current
    if (!editor) return
    const inner = Array.from(
      editor.querySelectorAll<HTMLElement>('[data-details-inner-id]'),
    ).find((element) => element.dataset.detailsInnerId === blockId)
    inner
      ?.querySelector<HTMLElement>(
        '[data-editor-input], .block-editor__code-textarea',
      )
      ?.focus()
  })
}

export const EditorBlockContent = ({
  block,
  disabled,
  embedded = false,
  imageUpload,
  interactions,
  model,
  placeholder,
  readOnly,
  readingMode = false,
  selectedImageBlockId,
  onSelectImage,
  onViewImage,
}: EditorBlockContentProps) => {
  const onKeyDown = interactions.blockKeyDown(block, model)
  const blockRef = useRef(block)
  blockRef.current = block

  const createNestedModel = (
    detailsBlock: DetailsBlockType,
  ): BlockEditorModel => {
    const getParent = () => {
      const current = blockRef.current
      return current.type === 'details' ? current : detailsBlock
    }
    const updateBlocks = (
      nextBlocks: EditorBlock[],
      options?: HistoryCommitOptions,
    ) => {
      const parent = getParent()
      model.replaceBlock({ ...parent, blocks: nextBlocks }, options)
    }
    const nested: BlockEditorModel = {
      ...model,
      blocks: getParent().blocks,
      blocksRef: { current: getParent().blocks },
      replaceBlock: (innerBlock, options) => {
        const parent = getParent()
        const nextBlocks = parent.blocks.map((item) =>
          item.id === innerBlock.id ? innerBlock : item,
        )
        updateBlocks(nextBlocks, options)
      },
      deleteToolbarBlock: (innerId) => {
        const parent = getParent()
        const removed = removeBlock(parent.blocks, innerId)
        const nextBlocks = removed.length
          ? removed
          : [createParagraphBlock()]
        updateBlocks(nextBlocks)
        if (!removed.length) focusInnerBlock(model, nextBlocks[0].id)
      },
      splitTextBlock: (innerId, beforeHtml, afterHtml) => {
        const parent = getParent()
        const index = parent.blocks.findIndex((item) => item.id === innerId)
        const current = parent.blocks[index]
        if (
          index < 0 ||
          !current ||
          !(
            current.type === 'paragraph' ||
            current.type === 'heading' ||
            current.type === 'quote'
          )
        ) {
          return
        }
        const paragraph = createParagraphBlock(afterHtml)
        const updated = { ...current, html: beforeHtml }
        updateBlocks([
          ...parent.blocks.slice(0, index),
          updated,
          paragraph,
          ...parent.blocks.slice(index + 1),
        ])
        focusInnerBlock(model, paragraph.id)
      },
      convertBlock: (innerId, choice, options) => {
        const parent = getParent()
        const source = parent.blocks.find((item) => item.id === innerId)
        if (!source || !canConvertBlock(source, choice).allowed) return
        let nextBlocks = convertBlockChoice(parent.blocks, innerId, choice)
        if (options?.resetContent) {
          if (choice.type === 'heading') {
            nextBlocks = updateBlock(nextBlocks, innerId, { html: '' })
          } else if (choice.type !== 'divider') {
            nextBlocks = updateBlock(nextBlocks, innerId, { html: '', code: '' })
          }
        }
        if (nextBlocks.every((item, index) => item === parent.blocks[index])) {
          focusInnerBlock(model, innerId)
          return
        }
        updateBlocks(nextBlocks)
        focusInnerBlock(model, innerId)
      },
      exitListBlockItem: (innerId, itemId) => {
        const parent = getParent()
        const paragraph = createParagraphBlock()
        const nextBlocks = exitListItem(
          parent.blocks,
          innerId,
          itemId,
          paragraph,
        )
        updateBlocks(nextBlocks)
        if (nextBlocks.some((item) => item.id === paragraph.id)) {
          focusInnerBlock(model, paragraph.id)
        }
      },
      appendTailDraft: () => null,
      focusBlock: (innerId) => focusInnerBlock(model, innerId),
    }
    return nested
  }

  switch (block.type) {
    case 'paragraph':
      return (
        <ParagraphBlock
          block={block}
          disabled={disabled}
          placeholder={placeholder}
          readOnly={readOnly}
          onChange={model.replaceBlock}
          onKeyDown={onKeyDown}
          onTextChange={(text) =>
            interactions.applyMarkdownShortcut(block.id, text, model)
          }
        />
      )
    case 'heading':
      return (
        <HeadingBlock
          block={block}
          disabled={disabled}
          readOnly={readOnly}
          onChange={model.replaceBlock}
          onKeyDown={onKeyDown}
        />
      )
    case 'quote':
      return (
        <QuoteBlock
          block={block}
          disabled={disabled}
          readOnly={readOnly}
          onChange={model.replaceBlock}
          onKeyDown={onKeyDown}
        />
      )
    case 'unordered-list':
    case 'ordered-list':
    case 'task-list':
      return (
        <ListBlock
          block={block}
          disabled={disabled}
          readOnly={readOnly}
          onChange={model.replaceBlock}
          onExitItem={(itemId) => model.exitListBlockItem(block.id, itemId)}
          onKeyDown={onKeyDown}
        />
      )
    case 'code':
      return (
        <CodeBlock
          block={block}
          disabled={disabled}
          readOnly={readOnly}
          readingMode={readingMode}
          onChange={model.replaceBlock}
        />
      )
    case 'image':
      return (
        <ImageBlock
          block={block}
          disabled={disabled}
          embedded={embedded}
          imageUpload={embedded ? undefined : imageUpload}
          readOnly={readOnly}
          readingMode={readingMode}
          selected={!embedded && selectedImageBlockId === block.id}
          onContinueWriting={() => {
            if (embedded) return
            const current = model.blocksRef.current
            const index = current.findIndex((item) => item.id === block.id)
            const next = index >= 0 ? current[index + 1] : undefined
            if (next && next.type !== 'image' && next.type !== 'divider') {
              model.focusBlock(next.id, 'start')
              return
            }
            const draftId = model.appendTailDraft(block.id)
            if (draftId) model.focusBlock(draftId, 'start')
          }}
          onSelect={(anchor) => {
            if (!embedded) onSelectImage(block.id, anchor)
          }}
          onView={() => onViewImage(block.id)}
          onWidthChange={(width) => model.replaceBlock({ ...block, width })}
        />
      )
    case 'table':
      return (
        <TableBlock
          block={block}
          disabled={disabled}
          readOnly={readOnly}
          onChange={model.replaceBlock}
          onDelete={() => model.deleteToolbarBlock(block.id)}
          onDismissContextMenu={interactions.dismissContextMenu}
          onRevertHistoryGroup={model.revertHistoryGroup}
          onKeyDown={onKeyDown}
        />
      )
    case 'details': {
      const nestedModel = createNestedModel(block)
      return (
        <DetailsBlock
          block={block}
          disabled={disabled}
          readOnly={readOnly}
          readingMode={readingMode}
          onChange={model.replaceBlock}
          renderInnerBlock={(innerBlock) => (
            <EditorBlockContent
              block={innerBlock}
              disabled={disabled}
              embedded
              imageUpload={imageUpload}
              interactions={interactions}
              model={nestedModel}
              readOnly={readOnly}
              readingMode={readingMode}
              selectedImageBlockId={selectedImageBlockId}
              onSelectImage={onSelectImage}
              onViewImage={onViewImage}
            />
          )}
        />
      )
    }
    case 'divider':
      return <hr className="block-editor__divider" />
    default:
      return assertNever(block)
  }
}
