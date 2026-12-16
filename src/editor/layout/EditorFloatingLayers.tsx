import { BlockSelectionToolbar } from '../toolbars/BlockSelectionToolbar'
import { SelectedImageToolbar } from '../blocks/image/SelectedImageToolbar'
import { ShortcutDrawer } from '../toolbars/ShortcutDrawer'
import { TextToolbar } from '../toolbars/TextToolbar'
import {
  clearSelectionFormatting,
  removeSelectionLink,
  setSelectionStyle,
  toggleInlineTag,
} from '@/editor/selection/inlineFormat'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { EditorImageUpload } from '../interactions/useEditorImageUpload'
import type { ImageBlock } from '@/model/types'
import { text } from '../text'

type EditorFloatingLayersProps = {
  disabled: boolean
  imageUpload: EditorImageUpload
  interactions: BlockEditorInteractions
  model: BlockEditorModel
  selectedImage: {
    block?: ImageBlock
    selection: { anchor: HTMLElement; blockId: string } | null
    clear: () => void
  }
  onViewImage: (blockId: string) => void
}

export const EditorFloatingLayers = ({
  disabled,
  imageUpload,
  interactions,
  model,
  selectedImage,
  onViewImage,
}: EditorFloatingLayersProps) => {
  const selection = selectedImage.selection
  const image = selection ? selectedImage.block : undefined
  const hasMultiSelection = model.selectedBlockIds.length > 0
  const selectedBlocks = hasMultiSelection
    ? model.blocks.filter((block) =>
        model.selectedBlockIds.includes(block.id),
      )
    : []
  const moveLabel = model.moveState
    ? model.moveState.targetBoundary >= model.blocks.length
      ? text.selection.moveEnd
      : text.selection.moveBefore(model.moveState.targetBoundary + 1)
    : null
  const inlineCropping = Boolean(
    image && imageUpload.inlineCrop?.blockId === image.id,
  )
  return (
    <>
      {hasMultiSelection ? (
        <BlockSelectionToolbar
          anchorRef={model.editorRef}
          clipboardStatus={interactions.selectionClipboardStatus}
          canMove={
            model.selectedBlockIds.length > 0 &&
            model.selectedBlockIds.length < model.blocks.length
          }
          count={model.selectedBlockIds.length}
          disabled={disabled}
          moving={Boolean(model.moveState)}
          moveLabel={moveLabel}
          selectedBlocks={selectedBlocks}
          onCancelMove={model.cancelMove}
          onClose={model.clearBlockSelection}
          onConfirmMove={model.confirmMove}
          onConvert={model.convertSelectedBlocks}
          onCopy={() => void interactions.copySelectedBlocks()}
          onCut={() => void interactions.cutSelectedBlocks()}
          onDelete={model.deleteSelectedBlocks}
          onDuplicate={model.duplicateSelectedBlocks}
          onFormat={model.formatSelected}
          onMove={model.beginMove}
          onParagraph={model.convertSelectedToParagraph}
        />
      ) : null}
      {!hasMultiSelection && interactions.textSelection ? (
        <TextToolbar
          selection={interactions.textSelection}
          onClearFormat={() =>
            interactions.runTextCommand(clearSelectionFormatting)
          }
          onClose={interactions.dismissTextToolbar}
          onRemoveLink={() => interactions.runTextCommand(removeSelectionLink)}
          onSetLink={interactions.setTextLink}
          onSetStyle={(property, color) =>
            interactions.runTextCommand((selection) =>
              setSelectionStyle(selection, property, color),
            )
          }
          onToggleFormat={(format) =>
            interactions.runTextCommand((selection) =>
              toggleInlineTag(selection, format),
            )
          }
        />
      ) : null}
      {model.shortcutDrawerOpen ? (
        <ShortcutDrawer onClose={() => model.setShortcutDrawerOpen(false)} />
      ) : null}
      {!hasMultiSelection && selection && image && !inlineCropping ? (
        <SelectedImageToolbar
          anchor={selection.anchor}
          block={image}
          disabled={disabled}
          imageUpload={imageUpload}
          onAlignChange={(align) => model.replaceBlock({ ...image, align })}
          onAltCancel={(initialAlt, historyKey) => {
            const reverted = model.revertHistoryGroup(historyKey)
            if (reverted) return
            const current = model.blocksRef.current.find(
              (block) => block.id === image.id,
            )
            if (
              current?.type === 'image' &&
              (current.alt ?? '') !== initialAlt
            ) {
              model.replaceBlock({ ...current, alt: initialAlt })
            }
          }}
          onAltChange={(alt, options) =>
            model.replaceBlock({ ...image, alt }, options)
          }
          onBreakHistoryGroup={model.breakHistoryGroup}
          onClose={(reason) => {
            const blockId = image.id
            selectedImage.clear()
            if (reason !== 'escape') return
            const figure = Array.from(
              model.editorRef.current?.querySelectorAll<HTMLElement>(
                '[data-block-focus-target]',
              ) ?? [],
            ).find(
              (element) =>
                element.closest<HTMLElement>('[data-block-id]')?.dataset
                  .blockId === blockId,
            )
            if (!figure) return
            if (document.activeElement !== figure) {
              figure.dataset.suppressImageSelect = 'true'
              figure.focus({ preventScroll: true })
            }
          }}
          onCrop={() => imageUpload.startCrop(image)}
          onView={() => onViewImage(image.id)}
          onWidthChange={(width) => model.replaceBlock({ ...image, width })}
        />
      ) : null}
    </>
  )
}
