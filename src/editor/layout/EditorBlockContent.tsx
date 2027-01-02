import { createParagraphBlock } from '@/model/blockModel'
import {
  convertBlockChoice,
  exitListItem,
  removeBlock,
} from '@/model/commands'
import type { HistoryCommitOptions } from '@/model/history'
import type {
  CodeBlock as CodeBlockType,
  DetailsBlock as DetailsBlockType,
  EditorBlock,
  ImageBlock as ImageBlockType,
  TableBlock as TableBlockType,
} from '@/model/types'
import { assertNever } from '@/model/assertNever'
import { useEditorFeatureState } from '@/lazy/useEditorFeature'
import { text } from '@/text'
import { DetailsBlock } from '../blocks/DetailsBlock'
import { getCodeLanguageLabel } from '../blocks/codeLanguageOptions'
import { HeadingBlock } from '../blocks/HeadingBlock'
import { ListBlock } from '../blocks/ListBlock'
import { ParagraphBlock } from '../blocks/ParagraphBlock'
import { QuoteBlock } from '../blocks/QuoteBlock'
import type { EditorImageUpload } from '../interactions/useEditorImageUpload'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import type { BlockEditorModel } from '../useBlockEditorModel'

type ContentModel = Pick<BlockEditorModel,
  'editorRef' | 'replaceBlock' | 'deleteToolbarBlock' | 'splitTextBlock' |
  'convertBlock' | 'exitListBlockItem' | 'focusBlock' | 'appendTailDraft' |
  'revertHistoryGroup'> & { blocksRef: { readonly current: EditorBlock[] } }

type EditorBlockContentProps = {
  info?: import('../api/types').EditorBlockInfo
  renderBlock?: BlockEditorModel['renderBlock']
  block: EditorBlock
  disabled: boolean
  embedded?: boolean
  imageUpload: EditorImageUpload
  interactions: BlockEditorInteractions
  model: ContentModel
  placeholder?: string
  readOnly: boolean
  readingMode?: boolean
  selectedImageBlockId?: string
  onSelectImage: (blockId: string, anchor: HTMLElement) => void
  onViewImage: (blockId: string) => void
}

const CODE_PREVIEW_HEIGHT = 176

const CodeBlockPlaceholder = ({ block }: { block: CodeBlockType }) => {
  const expandable = block.code.split('\n').length > 7 || block.code.length > 280
  return (
    <div
      aria-busy="true"
      className="block-editor__code block-editor__code--loading"
      data-block-loading="code"
    >
      <div className="block-editor__code-header">
        <span className="block-editor__code-language block-editor__code-language--text">
          {getCodeLanguageLabel(block.language)}
        </span>
      </div>
      <div
        className="block-editor__code-viewport"
        style={
          expandable ? { maxHeight: `${CODE_PREVIEW_HEIGHT}px` } : undefined
        }
      >
        <pre
          className="block-editor__code-input block-editor__code-highlight"
          style={{ margin: 0, minHeight: 110, padding: 16 }}
        >
          {block.code}
        </pre>
      </div>
    </div>
  )
}

const TableBlockPlaceholder = ({ block }: { block: TableBlockType }) => {
  const rowCount = Math.max(1, block.rows.length)
  const columnCount = Math.max(
    1,
    ...block.rows.map((row) =>
      row.reduce((total, cell) => total + Math.max(1, cell.colspan), 0),
    ),
  )
  return (
    <div
      aria-busy="true"
      className="block-editor__table-wrap block-editor__table-wrap--loading"
      data-block-loading="table"
    >
      <div className="block-editor__table-scroll">
        <table aria-hidden="true" className="block-editor__table">
          <tbody>
            {Array.from({ length: rowCount }, (_, rowIndex) => (
              <tr key={rowIndex}>
                {Array.from({ length: columnCount }, (_, columnIndex) => (
                  <td key={columnIndex} style={{ height: 48 }} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const ImageBlockPlaceholder = ({
  block,
  readingMode,
}: {
  block: ImageBlockType
  readingMode: boolean
}) => {
  if (readingMode && !block.url) return null
  return (
    <figure
      aria-busy="true"
      className="block-editor__image block-editor__image--loading"
      data-block-loading="image"
      style={{ textAlign: block.align }}
    >
      <div aria-hidden="true" className="block-editor__image-placeholder" />
    </figure>
  )
}

const BlockLoadError = ({
  kind,
  onRetry,
}: {
  kind: 'code' | 'table' | 'image'
  onRetry: () => void
}) => (
  <div
    className="block-editor__block-load-error"
    data-block-load-failed={kind}
    role="status"
  >
    <span>{text.lazyBlock.loadFailed}</span>
    <button type="button" onClick={onRetry}>
      {text.lazyBlock.retry}
    </button>
  </div>
)

const focusInnerBlock = (
  model: ContentModel,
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

export const EditorBlockContent = (props: EditorBlockContentProps) => {
  const { renderBlock, info, interactions, readOnly, disabled } = props
  const native = <NativeBlockContent {...props} />
  if (!renderBlock || !info) return native
  const content = renderBlock(info, native, readOnly || disabled, interactions.editor)
  if (content == null || content === native) return native
  return <div className="block-editor__host-content">{content}</div>
}

const NativeBlockContent = ({
  info,
  renderBlock,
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
  const codeBlock = useEditorFeatureState(
    'code-block',
    block.type === 'code',
  )
  const imageBlock = useEditorFeatureState(
    'image-block',
    block.type === 'image',
  )
  const tableBlock = useEditorFeatureState(
    'table-block',
    block.type === 'table',
  )
  const onKeyDown = interactions.blockKeyDown(block, model)
  const createNestedModel = (detailsBlock: DetailsBlockType): ContentModel => {
    const getParent = () => model.blocksRef.current.find(
      (item): item is DetailsBlockType => item.id === detailsBlock.id && item.type === 'details',
    )
    const updateBlocks = (
      nextBlocks: EditorBlock[],
      options?: HistoryCommitOptions,
    ) => {
      const parent = getParent()
      if (parent) model.replaceBlock({ ...parent, blocks: nextBlocks }, options)
    }
    const nested: ContentModel = {
      editorRef: model.editorRef,
      revertHistoryGroup: model.revertHistoryGroup,
      blocksRef: { get current() { return getParent()?.blocks ?? [] } },
      replaceBlock: (innerBlock, options) => {
        const parent = getParent()
        if (!parent) return
        const nextBlocks = parent.blocks.map((item) =>
          item.id === innerBlock.id ? innerBlock : item,
        )
        updateBlocks(nextBlocks, options)
      },
      deleteToolbarBlock: (innerId) => {
        const parent = getParent()
        if (!parent) return
        const nextBlocks = removeBlock(parent.blocks, innerId)
        updateBlocks(nextBlocks)
        if (parent.blocks.length === 1) focusInnerBlock(model, nextBlocks[0].id)
      },
      splitTextBlock: (innerId, beforeHtml, afterHtml) => {
        const parent = getParent()
        if (!parent) return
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
        if (!parent) return
        const nextBlocks = convertBlockChoice(parent.blocks, innerId, choice, options)
        if (nextBlocks === parent.blocks) return
        if (nextBlocks.every((item, index) => item === parent.blocks[index])) {
          focusInnerBlock(model, innerId)
          return
        }
        updateBlocks(nextBlocks)
        focusInnerBlock(model, innerId)
      },
      exitListBlockItem: (innerId, itemId) => {
        const parent = getParent()
        if (!parent) return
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
          keymap={interactions.keymap}
          readOnly={readOnly}
          onChange={model.replaceBlock}
          onExitItem={(itemId) => model.exitListBlockItem(block.id, itemId)}
          onKeyDown={onKeyDown}
        />
      )
    case 'code':
      if (codeBlock.status === 'error') {
        return <BlockLoadError kind="code" onRetry={codeBlock.retry} />
      }
      if (!codeBlock.module) return <CodeBlockPlaceholder block={block} />
      return (
        <codeBlock.module.CodeBlock
          hostItems={interactions.hostActions('code', [block.id])}
          block={block}
          disabled={disabled}
          keymap={interactions.keymap}
          readOnly={readOnly}
          readingMode={readingMode}
          onChange={model.replaceBlock}
        />
      )
    case 'image':
      if (imageBlock.status === 'error') {
        if (readingMode && !block.url) return null
        return <BlockLoadError kind="image" onRetry={imageBlock.retry} />
      }
      if (!imageBlock.module) {
        return (
          <ImageBlockPlaceholder block={block} readingMode={readingMode} />
        )
      }
      return (
        <imageBlock.module.ImageBlock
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
            if (next && next.type !== 'image' && next.type !== 'extension' && next.type !== 'divider') {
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
      if (tableBlock.status === 'error') {
        return <BlockLoadError kind="table" onRetry={tableBlock.retry} />
      }
      if (!tableBlock.module) return <TableBlockPlaceholder block={block} />
      return (
        <tableBlock.module.TableBlock
          block={block}
          disabled={disabled}
          keymap={interactions.keymap}
          readOnly={readOnly}
          onChange={model.replaceBlock}
          onDelete={() => model.deleteToolbarBlock(block.id)}
          onDismissContextMenu={interactions.dismissContextMenu}
          isContextMenuOpen={interactions.isContextMenuOpen}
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
          renderInnerBlock={(innerBlock, index) => (
            <EditorBlockContent
              block={innerBlock}
              info={info?.children?.[index]}
              renderBlock={renderBlock}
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
    case 'extension':
      return null // 扩展块只在顶层 EditorBlockRow 渲染
    case 'divider':
      return <hr className="block-editor__divider" />
    default:
      return assertNever(block)
  }
}
