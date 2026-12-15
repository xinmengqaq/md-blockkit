import { CodeBlock } from '../blocks/CodeBlock'
import { HeadingBlock } from '../blocks/HeadingBlock'
import { ImageBlock } from '../blocks/image/ImageBlock'
import { ListBlock } from '../blocks/ListBlock'
import { ParagraphBlock } from '../blocks/ParagraphBlock'
import { QuoteBlock } from '../blocks/QuoteBlock'
import { TableBlock } from '../blocks/table/TableBlock'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import type { BlockEditorModel } from '../useBlockEditorModel'
import { assertNever } from '@/model/assertNever'
import type { EditorBlock } from '@/model/types'

type EditorBlockContentProps = {
  block: EditorBlock
  disabled: boolean
  interactions: BlockEditorInteractions
  model: BlockEditorModel
  placeholder?: string
  readOnly: boolean
  selectedImageBlockId?: string
  onSelectImage: (blockId: string, anchor: HTMLElement) => void
}

export const EditorBlockContent = ({
  block,
  disabled,
  interactions,
  model,
  placeholder,
  readOnly,
  selectedImageBlockId,
  onSelectImage,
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
          readOnly={readOnly}
          selected={selectedImageBlockId === block.id}
          onSelect={(anchor) => onSelectImage(block.id, anchor)}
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
