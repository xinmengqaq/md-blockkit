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
import { assertNever } from '@/model/assertNever'
import type { EditorBlock } from '@/model/types'

type EditorBlockContentProps = {
  block: EditorBlock
  disabled: boolean
  imageUpload: EditorImageUpload
  interactions: BlockEditorInteractions
  model: BlockEditorModel
  placeholder?: string
  readOnly: boolean
  selectedImageBlockId?: string
  onSelectImage: (blockId: string, anchor: HTMLElement) => void
  onViewImage: (blockId: string) => void
}

export const EditorBlockContent = ({
  block,
  disabled,
  imageUpload,
  interactions,
  model,
  placeholder,
  readOnly,
  selectedImageBlockId,
  onSelectImage,
  onViewImage,
}: EditorBlockContentProps) => {
  const onKeyDown = interactions.blockKeyDown(block)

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
            interactions.applyMarkdownShortcut(block.id, text)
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
          onChange={model.replaceBlock}
        />
      )
    case 'image':
      return (
        <ImageBlock
          block={block}
          disabled={disabled}
          imageUpload={imageUpload}
          readOnly={readOnly}
          selected={selectedImageBlockId === block.id}
          onContinueWriting={() => {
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
          onSelect={(anchor) => onSelectImage(block.id, anchor)}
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
          onRevertHistoryGroup={model.revertHistoryGroup}
          onKeyDown={onKeyDown}
        />
      )
    case 'divider':
      return <hr className="block-editor__divider" />
    default:
      return assertNever(block)
  }
}
