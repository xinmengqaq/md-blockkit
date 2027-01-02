import { convertActionId } from '../actions/ids'
import type { BlockEditorInteractions } from '../useBlockEditorInteractions'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { EditorImageUpload } from '../interactions/useEditorImageUpload'
import type { ImageBlock } from '@/model/types'
import type { EditorShortcutInfo } from '../api/types'
import { text } from '../text'
import { useEditorFeature } from '@/lazy/useEditorFeature'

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
  shortcutCatalog: readonly EditorShortcutInfo[]
  showShortcutMenu: boolean
  onFind?: (value: string) => void
  onViewImage: (blockId: string) => void
}

export const EditorFloatingLayers = ({
  disabled,
  imageUpload,
  interactions,
  model,
  selectedImage,
  shortcutCatalog,
  showShortcutMenu,
  onFind,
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
  const contextMenu = interactions.contextMenu
  const showSelectionToolbar = hasMultiSelection && !contextMenu
  const showTextContextMenu = contextMenu?.kind === 'text'
  const showBlockContextMenu = Boolean(contextMenu && contextMenu.kind !== 'text')
  const showShortcutDrawer = showShortcutMenu && model.shortcutDrawerOpen
  const showSelectedImageToolbar =
    !hasMultiSelection &&
    Boolean(selection && image && !inlineCropping && !contextMenu)
  const needsOverlays =
    showSelectionToolbar ||
    showTextContextMenu ||
    showBlockContextMenu ||
    showShortcutDrawer ||
    showSelectedImageToolbar
  const overlays = useEditorFeature('floating-overlays', needsOverlays)

  return (
    <>
      {overlays && showSelectionToolbar ? (
        <overlays.BlockSelectionToolbar
          hostItems={interactions.hostActions('selection', model.selectedBlockIds)}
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
          onConvert={(choice) => {
            void interactions.dispatchAction(convertActionId(choice), {
              scope: 'selection',
              selectedBlockIds: model.selectedBlockIds,
            })
          }}
          onCopy={() => void interactions.copySelectedBlocks()}
          onCut={() => void interactions.cutSelectedBlocks()}
          onDelete={model.deleteSelectedBlocks}
          onDuplicate={() => {
            void interactions.dispatchAction('block:duplicate', {
              scope: 'selection',
              selectedBlockIds: model.selectedBlockIds,
            })
          }}
          onFormat={model.formatSelected}
          onMove={model.beginMove}
          onParagraph={() => {
            void interactions.dispatchAction('convert:paragraph', {
              scope: 'selection',
              selectedBlockIds: model.selectedBlockIds,
            })
          }}
        />
      ) : null}
      {overlays && contextMenu?.kind === 'text' ? (
        <overlays.TextContextMenu
          hostItems={interactions.hostActions('context', [
            contextMenu.selection.editable.closest<HTMLElement>('[data-details-inner-id]')?.dataset.detailsInnerId ??
            contextMenu.selection.editable.closest<HTMLElement>('[data-block-id]')?.dataset.blockId ?? '',
          ], 'after', contextMenu.selection.range.toString())}
          menu={contextMenu}
          onClearFormat={interactions.clearTextFormatting}
          onClose={() =>
            interactions.dismissContextMenu({
              keepSelection: true,
              restoreFocus: true,
            })
          }
          onCopy={interactions.copyTextSelection}
          onFind={onFind && (() => {
            const value = contextMenu.selection.range.toString()
            interactions.dismissContextMenu({ keepSelection: true })
            onFind(value)
          })}
          onCut={interactions.cutTextSelection}
          onPaste={interactions.pasteTextSelection}
          onRemoveLink={interactions.removeTextLink}
          onSetLink={interactions.setTextLink}
          onSetStyle={interactions.setTextStyle}
          onToggleFormat={interactions.toggleTextFormat}
        />
      ) : null}
      {overlays && contextMenu && contextMenu.kind !== 'text' ? (
        <overlays.BlockContextMenu
          key={
            contextMenu.kind === 'block'
              ? `block:${contextMenu.blockId}`
              : 'selection'
          }
          imageUpload={imageUpload}
          interactions={interactions}
          menu={contextMenu}
          model={model}
        />
      ) : null}
      {overlays && showShortcutDrawer ? (
        <overlays.ShortcutDrawer
          shortcuts={shortcutCatalog}
          onClose={() => model.setShortcutDrawerOpen(false)}
        />
      ) : null}
      {overlays && showSelectedImageToolbar && selection && image ? (
        <overlays.SelectedImageToolbar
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
