import { getMarkdownBlockShortcut } from './interactions/keyboard'
import {
  createPasteBlocksHandler,
  type ImagePasteHandlers,
} from './interactions/usePasteBlocks'
import { createEditorKeyboardHandlers } from './interactions/useEditorKeyboard'
import { useFloatingUiDismiss } from './interactions/useFloatingUiDismiss'
import { useSelectionClipboard } from './interactions/useSelectionClipboard'
import { useTextToolbar } from './toolbars/useTextToolbar'
import type { BlockEditorModel } from './useBlockEditorModel'

export const useBlockEditorInteractions = (
  model: BlockEditorModel,
  readOnly: boolean,
  disabled: boolean,
  legacyPaste: boolean,
  legacyImageFlow: boolean,
  onSaveShortcut?: () => void,
  imageHandlers?: ImagePasteHandlers,
) => {
  const textToolbar = useTextToolbar(model, readOnly, disabled)
  const selectionClipboard = useSelectionClipboard(model, readOnly, disabled)
  const dismissFloatingUi = useFloatingUiDismiss(
    model,
    textToolbar.textSelection,
    textToolbar.textSelectionRef,
    textToolbar.dismissTextToolbar,
  )
  const { blockKeyDown, editorKeyDown } = createEditorKeyboardHandlers(
    model,
    readOnly,
    disabled,
    textToolbar.textSelectionRef,
    textToolbar.runTextCommand,
    textToolbar.setTextLink,
    onSaveShortcut,
  )

  // 输入层识别 Markdown 快捷语法，文档层只接收转换目标
  const applyMarkdownShortcut = (blockId: string, text: string) => {
    if (readOnly || disabled) return false
    const choice = getMarkdownBlockShortcut(text)
    if (!choice) return false
    model.convertBlock(blockId, choice, { resetContent: true })
    return true
  }

  return {
    textSelection: textToolbar.textSelection,
    dismissTextToolbar: textToolbar.dismissTextToolbar,
    dismissFloatingUi,
    pasteBlocks: createPasteBlocksHandler(
      model,
      readOnly,
      disabled,
      legacyPaste,
      legacyImageFlow,
      imageHandlers,
    ),
    applyMarkdownShortcut,
    copySelectedBlocks: selectionClipboard.copySelectedBlocks,
    cutSelectedBlocks: selectionClipboard.cutSelectedBlocks,
    selectionClipboardStatus: selectionClipboard.selectionClipboardStatus,
    runTextCommand: textToolbar.runTextCommand,
    setTextLink: textToolbar.setTextLink,
    blockKeyDown,
    editorKeyDown,
    openTextToolbarOnRightMouseDown:
      textToolbar.openTextToolbarOnRightMouseDown,
    openTextToolbarOnContextMenu: textToolbar.openTextToolbarOnContextMenu,
  }
}

export type BlockEditorInteractions = ReturnType<
  typeof useBlockEditorInteractions
>
