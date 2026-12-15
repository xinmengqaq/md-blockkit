import { getMarkdownBlockShortcut } from './interactions/keyboard'
import { createPasteBlocksHandler } from './interactions/usePasteBlocks'
import { createEditorKeyboardHandlers } from './interactions/useEditorKeyboard'
import { useFloatingUiDismiss } from './interactions/useFloatingUiDismiss'
import { useTextToolbar } from './toolbars/useTextToolbar'
import type { BlockEditorModel } from './useBlockEditorModel'

export const useBlockEditorInteractions = (
  model: BlockEditorModel,
  readOnly: boolean,
  onSaveShortcut?: () => void,
  onImagePasteRejected?: () => void,
) => {
  const textToolbar = useTextToolbar(model, readOnly)
  const dismissFloatingUi = useFloatingUiDismiss(
    model,
    textToolbar.textSelection,
    textToolbar.textSelectionRef,
    textToolbar.dismissTextToolbar,
  )
  const { blockKeyDown, editorKeyDown } = createEditorKeyboardHandlers(
    model,
    readOnly,
    textToolbar.textSelectionRef,
    textToolbar.runTextCommand,
    textToolbar.setTextLink,
    onSaveShortcut,
  )

  // 输入层识别 Markdown 快捷语法，文档层只接收转换目标
  const applyMarkdownShortcut = (blockId: string, text: string) => {
    const choice = getMarkdownBlockShortcut(text)
    if (!choice) return
    model.convertBlock(blockId, choice, { resetContent: true })
  }

  return {
    textSelection: textToolbar.textSelection,
    dismissTextToolbar: textToolbar.dismissTextToolbar,
    dismissFloatingUi,
    pasteBlocks: createPasteBlocksHandler(
      model,
      readOnly,
      onImagePasteRejected,
    ),
    applyMarkdownShortcut,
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
