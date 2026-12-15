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
}

export const EditorFloatingLayers = ({
  disabled,
  imageUpload,
  interactions,
  model,
  selectedImage,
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
      {!hasMultiSelection && selection && image ? (
        <SelectedImageToolbar
          anchor={selection.anchor}
          block={image}
          disabled={disabled}
          imageUpload={imageUpload}
          onAlignChange={(align) => model.replaceBlock({ ...image, align })}
          onAltChange={(alt) => model.replaceBlock({ ...image, alt })}
          onWidthChange={(width) => model.replaceBlock({ ...image, width })}
          onClose={selectedImage.clear}
        />
      ) : null}
    </>
  )
}
