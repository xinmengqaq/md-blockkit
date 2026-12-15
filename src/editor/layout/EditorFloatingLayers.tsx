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
  return (
    <>
      {model.selectedBlockIds.length ? (
        <BlockSelectionToolbar
          count={model.selectedBlockIds.length}
          disabled={disabled}
          onClose={model.clearBlockSelection}
          onDelete={model.deleteSelectedBlocks}
          onParagraph={model.convertSelectedToParagraph}
          onFormat={model.formatSelected}
        />
      ) : null}
      {interactions.textSelection ? (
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
      {selection && image ? (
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
